import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CommunityPostStatus,
  CommunityPostType,
  NotificationType,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  NOTIFICATIONS_FACADE,
  type NotificationsFacade,
} from '../notifications/notifications.facade';
import {
  COMMENTS_PER_DAY,
  FEED_PAGE,
  POSTS_PER_DAY,
  REPORTS_TO_REVIEW,
  expiryFor,
  publicName,
  reviewReasonFor,
  waNumber,
} from './community.util';
import type { CommentDto, CreatePostDto, ReportDto } from './dto/community.dto';

interface AuditLogger {
  log(params: Record<string, unknown>): Promise<void>;
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const COMMUNITY_SETTING_KEY = 'community.enabled';

/**
 * Nexo Comunidad: red de utilidad por zona. Cada publicación tiene un tipo (no
 * hay muro libre); lo dudoso (política, religión, enlaces) queda en revisión y
 * los reportes de varios vecinos también la activan.
 */
@Injectable()
export class CommunityService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATIONS_FACADE)
    private readonly notifications: NotificationsFacade,
    @Inject('AUDIT_SERVICE') private readonly audit: AuditLogger
  ) {}

  // ── Interruptor ──────────────────────────────────────────────────────────
  // La administración lo enciende (ajuste `community.enabled`); apagado por
  // defecto. Se lee directo de la tabla con un caché corto.
  private enabledCache: { value: boolean; expiresAt: number } | null = null;

  async isEnabled(): Promise<boolean> {
    const now = Date.now();
    if (this.enabledCache && this.enabledCache.expiresAt > now)
      return this.enabledCache.value;
    const row = await this.prisma.platformSetting.findUnique({
      where: { key: COMMUNITY_SETTING_KEY },
      select: { value: true },
    });
    const value = row?.value === true;
    this.enabledCache = { value, expiresAt: now + 15_000 };
    return value;
  }

  private async assertEnabled() {
    if (!(await this.isEnabled()))
      throw new ForbiddenException(
        'Nexo Comunidad todavía no está activo en tu zona.'
      );
  }

  // ── Publicar ─────────────────────────────────────────────────────────────

  async create(userId: string, dto: CreatePostDto) {
    await this.assertEnabled();
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { phoneVerifiedAt: true, municipality: true, parish: true },
    });
    if (!user?.phoneVerifiedAt)
      throw new ForbiddenException(
        'Verifica tu teléfono para publicar: así los vecinos saben que eres una persona real.'
      );

    const recent = await this.prisma.communityPost.count({
      where: {
        authorId: userId,
        createdAt: { gt: new Date(Date.now() - DAY_MS) },
      },
    });
    if (recent >= POSTS_PER_DAY)
      throw new HttpException(
        `Llegaste al máximo de ${POSTS_PER_DAY} publicaciones por día. Intenta mañana.`,
        HttpStatus.TOO_MANY_REQUESTS
      );

    const municipality = dto.municipality || user.municipality || null;
    if (!municipality)
      throw new BadRequestException(
        'Indica tu municipio para que los vecinos de tu zona te vean.'
      );
    const parish =
      dto.parish || (dto.municipality ? null : user.parish) || null;

    const reviewReason = reviewReasonFor(`${dto.title} ${dto.body ?? ''}`);
    const post = await this.prisma.communityPost.create({
      data: {
        authorId: userId,
        type: dto.type,
        title: dto.title,
        body: dto.body || null,
        priceUsd:
          dto.type === CommunityPostType.SELL && dto.priceUsd != null
            ? new Prisma.Decimal(dto.priceUsd)
            : null,
        municipality,
        parish,
        allowWhatsapp: dto.allowWhatsapp ?? true,
        status: reviewReason
          ? CommunityPostStatus.REVIEW
          : CommunityPostStatus.OPEN,
        reviewReason,
        expiresAt: expiryFor(dto.type),
      },
    });
    return {
      data: { id: post.id, status: post.status, inReview: !!reviewReason },
    };
  }

  // ── Lectura pública ──────────────────────────────────────────────────────

  private visibleWhere(): Prisma.CommunityPostWhereInput {
    return {
      status: CommunityPostStatus.OPEN,
      expiresAt: { gt: new Date() },
    };
  }

  private shape(p: {
    id: string;
    type: CommunityPostType;
    title: string;
    body: string | null;
    priceUsd: Prisma.Decimal | null;
    municipality: string;
    parish: string | null;
    status: CommunityPostStatus;
    createdAt: Date;
    author: { firstName: string };
    _count?: { comments: number };
  }) {
    return {
      id: p.id,
      type: p.type,
      title: p.title,
      body: p.body,
      priceUsd: p.priceUsd ? Number(p.priceUsd) : null,
      municipality: p.municipality,
      parish: p.parish,
      status: p.status,
      createdAt: p.createdAt,
      authorName: publicName(p.author.firstName),
      commentCount: p._count?.comments ?? 0,
    };
  }

  async feed(query: {
    municipality?: string;
    parish?: string;
    type?: CommunityPostType;
    cursor?: string;
  }) {
    if (!(await this.isEnabled()))
      return { enabled: false, data: [], nextCursor: null };
    const where: Prisma.CommunityPostWhereInput = {
      ...this.visibleWhere(),
      ...(query.municipality ? { municipality: query.municipality } : {}),
      ...(query.parish ? { parish: query.parish } : {}),
      ...(query.type ? { type: query.type } : {}),
    };
    const rows = await this.prisma.communityPost.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: FEED_PAGE + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      include: {
        author: { select: { firstName: true } },
        _count: { select: { comments: { where: { hidden: false } } } },
      },
    });
    const more = rows.length > FEED_PAGE;
    const page = more ? rows.slice(0, FEED_PAGE) : rows;
    return {
      enabled: true,
      data: page.map((p) => this.shape(p)),
      nextCursor: more ? page[page.length - 1].id : null,
    };
  }

  /** «Hoy en tu zona»: lo nuevo de la zona de todo WorkPlace, en un solo lugar. */
  async today(municipality?: string) {
    if (!(await this.isEnabled())) return { enabled: false };
    const since = new Date(Date.now() - 2 * DAY_MS);
    const [posts, notices, lots] = await Promise.all([
      this.prisma.communityPost.findMany({
        where: {
          ...this.visibleWhere(),
          ...(municipality ? { municipality } : {}),
          createdAt: { gt: new Date(Date.now() - 3 * DAY_MS) },
        },
        orderBy: { createdAt: 'desc' },
        take: 6,
        include: {
          author: { select: { firstName: true } },
          _count: { select: { comments: { where: { hidden: false } } } },
        },
      }),
      this.prisma.stockNotice.findMany({
        where: {
          createdAt: { gt: since },
          ...(municipality ? { commerce: { municipality } } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          text: true,
          createdAt: true,
          commerce: { select: { name: true } },
        },
      }),
      this.prisma.preorderLot.findMany({
        where: {
          status: 'OPEN',
          cutoffAt: { gt: new Date() },
          ...(municipality ? { organizer: { municipality } } : {}),
        },
        orderBy: { cutoffAt: 'asc' },
        take: 3,
        select: { id: true, title: true, origin: true, cutoffAt: true },
      }),
    ]);
    return {
      enabled: true,
      posts: posts.map((p) => this.shape(p)),
      notices: notices.map((n) => ({
        id: n.id,
        text: n.text,
        commerceName: n.commerce.name,
        createdAt: n.createdAt,
      })),
      lots,
    };
  }

  async detail(id: string, viewer?: { id: string; role?: string } | null) {
    await this.assertEnabled();
    const post = await this.prisma.communityPost.findUnique({
      where: { id },
      include: {
        author: {
          select: { firstName: true, phone: true, phoneVerifiedAt: true },
        },
        _count: { select: { comments: { where: { hidden: false } } } },
      },
    });
    const isStaff = viewer?.role === 'ADMIN' || viewer?.role === 'SUPERADMIN';
    const isAuthor = !!viewer && viewer.id === post?.authorId;
    const visible =
      post &&
      (post.status === CommunityPostStatus.OPEN ||
        post.status === CommunityPostStatus.RESOLVED ||
        isAuthor ||
        isStaff);
    if (!post || !visible)
      throw new NotFoundException('Esta publicación ya no está disponible.');

    const comments = await this.prisma.communityComment.findMany({
      where: { postId: id, hidden: false },
      orderBy: { createdAt: 'asc' },
      take: 100,
      include: { author: { select: { firstName: true } } },
    });
    // El teléfono del autor solo lo ve alguien con sesión, y solo si lo permitió.
    const whatsapp =
      viewer && post.allowWhatsapp && post.author.phoneVerifiedAt
        ? waNumber(post.author.phone)
        : null;
    return {
      data: {
        ...this.shape(post),
        isAuthor,
        reviewReason: isAuthor || isStaff ? post.reviewReason : null,
        whatsapp,
        comments: comments.map((c) => ({
          id: c.id,
          body: c.body,
          createdAt: c.createdAt,
          authorName: publicName(c.author.firstName),
          mine: viewer?.id === c.authorId,
        })),
      },
    };
  }

  async mine(userId: string) {
    const rows = await this.prisma.communityPost.findMany({
      where: { authorId: userId, status: { not: CommunityPostStatus.REMOVED } },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        author: { select: { firstName: true } },
        _count: { select: { comments: { where: { hidden: false } } } },
      },
    });
    return {
      data: rows.map((p) => ({
        ...this.shape(p),
        reviewReason: p.reviewReason,
      })),
    };
  }

  // ── Interacción ──────────────────────────────────────────────────────────

  async comment(userId: string, postId: string, dto: CommentDto) {
    await this.assertEnabled();
    const post = await this.prisma.communityPost.findUnique({
      where: { id: postId },
      select: {
        id: true,
        title: true,
        status: true,
        authorId: true,
        expiresAt: true,
      },
    });
    if (
      !post ||
      post.status !== CommunityPostStatus.OPEN ||
      post.expiresAt <= new Date()
    )
      throw new NotFoundException('Esta publicación ya no recibe comentarios.');

    const recent = await this.prisma.communityComment.count({
      where: {
        authorId: userId,
        createdAt: { gt: new Date(Date.now() - DAY_MS) },
      },
    });
    if (recent >= COMMENTS_PER_DAY)
      throw new HttpException(
        'Demasiados comentarios hoy. Intenta mañana.',
        HttpStatus.TOO_MANY_REQUESTS
      );

    const flagged = !!reviewReasonFor(dto.body);
    const comment = await this.prisma.communityComment.create({
      data: { postId, authorId: userId, body: dto.body, hidden: flagged },
    });

    if (!flagged && post.authorId !== userId) {
      const author = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { firstName: true },
      });
      Promise.resolve()
        .then(() =>
          this.notifications.createForUser(
            post.authorId,
            {
              type: NotificationType.ACTIVITY,
              title: 'Respondieron tu publicación',
              message: `${publicName(author?.firstName)} comentó en «${post.title}».`,
              color: 'blue',
              link: `/nexo/${post.id}`,
            },
            { telegram: true }
          )
        )
        .catch(() => undefined);
    }
    return { data: { id: comment.id, inReview: flagged } };
  }

  async resolve(userId: string, postId: string) {
    const post = await this.ownPost(userId, postId);
    if (post.status === CommunityPostStatus.REMOVED)
      throw new NotFoundException('Esta publicación ya no existe.');
    await this.prisma.communityPost.update({
      where: { id: postId },
      data: { status: CommunityPostStatus.RESOLVED },
    });
    return { data: { id: postId, status: CommunityPostStatus.RESOLVED } };
  }

  async removeOwn(userId: string, postId: string) {
    await this.ownPost(userId, postId);
    await this.prisma.communityPost.update({
      where: { id: postId },
      data: {
        status: CommunityPostStatus.REMOVED,
        reviewReason: 'retirada por su autor',
      },
    });
    return { data: { id: postId, status: CommunityPostStatus.REMOVED } };
  }

  private async ownPost(userId: string, postId: string) {
    const post = await this.prisma.communityPost.findUnique({
      where: { id: postId },
      select: { id: true, authorId: true, status: true },
    });
    if (!post) throw new NotFoundException('Esta publicación no existe.');
    if (post.authorId !== userId)
      throw new ForbiddenException('Solo su autor puede hacer esto.');
    return post;
  }

  async report(userId: string, dto: ReportDto) {
    await this.assertEnabled();
    if (!!dto.postId === !!dto.commentId)
      throw new BadRequestException(
        'Indica qué publicación o comentario reportas.'
      );

    if (dto.postId) {
      const post = await this.prisma.communityPost.findUnique({
        where: { id: dto.postId },
        select: { id: true, authorId: true, status: true },
      });
      if (!post) throw new NotFoundException('Esta publicación no existe.');
      if (post.authorId === userId)
        throw new BadRequestException(
          'No puedes reportar tu propia publicación.'
        );
      await this.prisma.communityReport
        .create({
          data: { reporterId: userId, postId: dto.postId, reason: dto.reason },
        })
        .catch((e) => {
          if (e?.code !== 'P2002') throw e; // ya la habías reportado
        });
      const count = await this.prisma.communityReport.count({
        where: { postId: dto.postId },
      });
      if (
        count >= REPORTS_TO_REVIEW &&
        post.status === CommunityPostStatus.OPEN
      ) {
        await this.prisma.communityPost.update({
          where: { id: dto.postId },
          data: {
            status: CommunityPostStatus.REVIEW,
            reviewReason: `${count} reportes de vecinos`,
          },
        });
      }
    } else {
      const comment = await this.prisma.communityComment.findUnique({
        where: { id: dto.commentId },
        select: { id: true, authorId: true },
      });
      if (!comment) throw new NotFoundException('Este comentario no existe.');
      if (comment.authorId === userId)
        throw new BadRequestException(
          'No puedes reportar tu propio comentario.'
        );
      await this.prisma.communityReport
        .create({
          data: {
            reporterId: userId,
            commentId: dto.commentId,
            reason: dto.reason,
          },
        })
        .catch((e) => {
          if (e?.code !== 'P2002') throw e;
        });
      const count = await this.prisma.communityReport.count({
        where: { commentId: dto.commentId },
      });
      if (count >= REPORTS_TO_REVIEW)
        await this.prisma.communityComment.update({
          where: { id: dto.commentId },
          data: { hidden: true },
        });
    }
    return { data: { ok: true } };
  }

  // ── Moderación (administración) ──────────────────────────────────────────

  async moderationQueue() {
    const [posts, comments] = await Promise.all([
      this.prisma.communityPost.findMany({
        where: { status: CommunityPostStatus.REVIEW },
        orderBy: { createdAt: 'asc' },
        take: 100,
        include: {
          author: { select: { firstName: true, lastName: true } },
          _count: { select: { reports: true } },
        },
      }),
      this.prisma.communityComment.findMany({
        where: { hidden: true },
        orderBy: { createdAt: 'asc' },
        take: 100,
        include: {
          author: { select: { firstName: true, lastName: true } },
          _count: { select: { reports: true } },
        },
      }),
    ]);
    return {
      data: {
        posts: posts.map((p) => ({
          id: p.id,
          type: p.type,
          title: p.title,
          body: p.body,
          municipality: p.municipality,
          createdAt: p.createdAt,
          reviewReason: p.reviewReason,
          reports: p._count.reports,
          authorName: `${p.author.firstName} ${p.author.lastName}`.trim(),
        })),
        comments: comments.map((c) => ({
          id: c.id,
          postId: c.postId,
          body: c.body,
          createdAt: c.createdAt,
          reports: c._count.reports,
          authorName: `${c.author.firstName} ${c.author.lastName}`.trim(),
        })),
      },
    };
  }

  async moderatePost(
    adminId: string,
    postId: string,
    action: 'APPROVE' | 'REMOVE',
    reason?: string
  ) {
    const post = await this.prisma.communityPost.findUnique({
      where: { id: postId },
      select: { id: true, status: true, authorId: true, title: true },
    });
    if (!post) throw new NotFoundException('Esta publicación no existe.');
    const approve = action === 'APPROVE';
    await this.prisma.communityPost.update({
      where: { id: postId },
      data: approve
        ? { status: CommunityPostStatus.OPEN, reviewReason: null }
        : {
            status: CommunityPostStatus.REMOVED,
            reviewReason: reason?.trim() || 'no corresponde a la red',
          },
    });
    if (approve) {
      // Quitar los reportes viejos evita que vuelva a revisión por los mismos.
      await this.prisma.communityReport.deleteMany({ where: { postId } });
    }
    await this.audit.log({
      userId: adminId,
      action: 'UPDATE',
      module: 'community',
      entityId: postId,
      summary: approve
        ? 'Publicación de Nexo aprobada'
        : 'Publicación de Nexo retirada',
      details: { reason: reason ?? null, previousStatus: post.status },
    });
    if (!approve) {
      Promise.resolve()
        .then(() =>
          this.notifications.createForUser(
            post.authorId,
            {
              type: NotificationType.ACTIVITY,
              title: 'Retiramos una publicación',
              message: `«${post.title}» no cumple las normas de Nexo (solo avisos útiles de la zona).`,
              color: 'amber',
              link: '/nexo',
            },
            { telegram: true }
          )
        )
        .catch(() => undefined);
    }
    return { data: { id: postId, status: approve ? 'OPEN' : 'REMOVED' } };
  }

  async moderateComment(
    adminId: string,
    commentId: string,
    action: 'APPROVE' | 'REMOVE'
  ) {
    const comment = await this.prisma.communityComment.findUnique({
      where: { id: commentId },
      select: { id: true },
    });
    if (!comment) throw new NotFoundException('Este comentario no existe.');
    if (action === 'APPROVE') {
      await this.prisma.communityComment.update({
        where: { id: commentId },
        data: { hidden: false },
      });
      await this.prisma.communityReport.deleteMany({ where: { commentId } });
    } else {
      await this.prisma.communityComment.delete({ where: { id: commentId } });
    }
    await this.audit.log({
      userId: adminId,
      action: 'UPDATE',
      module: 'community',
      entityId: commentId,
      summary:
        action === 'APPROVE'
          ? 'Comentario de Nexo aprobado'
          : 'Comentario de Nexo retirado',
      details: {},
    });
    return { data: { id: commentId } };
  }
}
