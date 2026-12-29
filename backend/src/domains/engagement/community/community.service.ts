import {
  BadRequestException,
  ConflictException,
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
import { CommunityAlertsService } from './community-alerts.service';
import {
  accentVariants,
  searchTokens,
} from '../../../common/utils/search-tokens.util';
import {
  NOTIFICATIONS_FACADE,
  type NotificationsFacade,
} from '../notifications/notifications.facade';
import {
  COMMENTS_PER_DAY,
  FEED_PAGE,
  POSTS_PER_DAY,
  REPORTS_TO_REVIEW,
  existingCommunityPhotos,
  expiryFor,
  INTEREST_MILESTONES,
  isSeeking,
  SEEKING_AFTER_HOURS,
  INTEREST_TYPES,
  renewableNow,
  RENEW_BEFORE_DAYS,
  helpfulTier,
  inCaptainZone,
  median,
  safeVtpUrl,
  snippet,
  REPLY_ALERT_WINDOW_MS,
  MAX_THREAD_ALERTS,
  publicName,
  removeCommunityPhotos,
  reviewReasonFor,
  waNumber,
  type Zone,
} from './community.util';
import type { CommentDto, CreatePostDto, ReportDto } from './dto/community.dto';

interface AuditLogger {
  log(params: Record<string, unknown>): Promise<void>;
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const COMMUNITY_SETTING_KEY = 'community.enabled';
/** Tope de vecinos que se pueden seguir y de avisos por publicación. */
const MAX_FOLLOWING = 100;
const MAX_FOLLOWER_ALERTS = 50;
const MAX_CAPTAIN_ALERTS = 10;

/**
 * Nexo Comunidad: red de utilidad por zona. Cada publicación tiene un tipo (no
 * hay muro libre); lo dudoso (política, religión, enlaces) queda en revisión y
 * los reportes de varios vecinos también la activan.
 */
/** Lo que se cuenta de cada publicación: respuestas visibles y «yo también». */
const POST_COUNTS = {
  select: { comments: { where: { hidden: false } }, interests: true },
} as const;

@Injectable()
export class CommunityService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATIONS_FACADE)
    private readonly notifications: NotificationsFacade,
    @Inject('AUDIT_SERVICE') private readonly audit: AuditLogger,
    private readonly alerts: CommunityAlertsService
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

  // Enlace opcional a VTP (transporte): solo se enlaza, no se integra.
  private vtpCache: { value: string | null; expiresAt: number } | null = null;

  private async vtpUrl(): Promise<string | null> {
    const now = Date.now();
    if (this.vtpCache && this.vtpCache.expiresAt > now)
      return this.vtpCache.value;
    const row = await this.prisma.platformSetting.findUnique({
      where: { key: 'community.vtpUrl' },
      select: { value: true },
    });
    const value = safeVtpUrl(row?.value);
    this.vtpCache = { value, expiresAt: now + 15_000 };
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

    const photos = existingCommunityPhotos(dto.photos ?? []);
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
        photos,
        status: reviewReason
          ? CommunityPostStatus.REVIEW
          : CommunityPostStatus.OPEN,
        reviewReason,
        expiresAt: expiryFor(dto.type),
      },
    });
    if (!reviewReason) {
      this.notifyFollowers(userId, post.id, post.title);
      this.alerts.notifyNewPost({
        id: post.id,
        title: post.title,
        body: post.body,
        municipality,
        parish,
        authorId: userId,
      });
    } else this.notifyCaptains(municipality, parish, reviewReason);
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
    photos?: string[];
    createdAt: Date;
    author: { firstName: string };
    _count?: { comments: number; interests?: number };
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
      photos: p.photos ?? [],
      createdAt: p.createdAt,
      authorName: publicName(p.author.firstName),
      commentCount: p._count?.comments ?? 0,
      interestCount: p._count?.interests ?? 0,
      seeking: isSeeking({
        type: p.type,
        status: p.status,
        createdAt: p.createdAt,
        commentCount: p._count?.comments ?? 0,
      }),
    };
  }

  async feed(query: {
    municipality?: string;
    parish?: string;
    type?: CommunityPostType;
    cursor?: string;
    q?: string;
    seeking?: boolean;
  }) {
    if (!(await this.isEnabled()))
      return { enabled: false, data: [], nextCursor: null };
    // Cada palabra debe estar en el título o el detalle, en cualquier orden y con o sin tilde.
    const tokens = query.q ? searchTokens(query.q.slice(0, 80)) : [];
    const where: Prisma.CommunityPostWhereInput = {
      ...this.visibleWhere(),
      ...(tokens.length
        ? {
            AND: tokens.map((t) => ({
              OR: accentVariants(t).flatMap((v) => [
                { title: { contains: v, mode: 'insensitive' as const } },
                { body: { contains: v, mode: 'insensitive' as const } },
              ]),
            })),
          }
        : {}),
      ...(query.municipality ? { municipality: query.municipality } : {}),
      ...(query.parish ? { parish: query.parish } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.seeking
        ? {
            type: CommunityPostType.NEED,
            createdAt: {
              lte: new Date(Date.now() - SEEKING_AFTER_HOURS * 3_600_000),
            },
            comments: { none: { hidden: false } },
          }
        : {}),
    };
    const rows = await this.prisma.communityPost.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: FEED_PAGE + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      include: {
        author: { select: { firstName: true } },
        _count: POST_COUNTS,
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
          _count: POST_COUNTS,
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
      vtpUrl: await this.vtpUrl(),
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
        _count: POST_COUNTS,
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
    const helpful = await this.helpfulCounts([
      post.authorId,
      ...comments.map((c) => c.authorId),
    ]);
    const interested = viewer
      ? !!(await this.prisma.communityPostInterest.findUnique({
          where: { postId_userId: { postId: id, userId: viewer.id } },
          select: { id: true },
        }))
      : false;
    const following =
      viewer && !isAuthor
        ? !!(await this.prisma.communityFollow.findUnique({
            where: {
              followerId_followedId: {
                followerId: viewer.id,
                followedId: post.authorId,
              },
            },
            select: { id: true },
          }))
        : false;
    // El teléfono del autor solo lo ve alguien con sesión, y solo si lo permitió.
    const whatsapp =
      viewer && post.allowWhatsapp && post.author.phoneVerifiedAt
        ? waNumber(post.author.phone)
        : null;
    return {
      data: {
        ...this.shape(post),
        isAuthor,
        authorId: post.authorId,
        authorTier: helpfulTier(helpful.get(post.authorId) ?? 0),
        following,
        interested,
        reviewReason: isAuthor || isStaff ? post.reviewReason : null,
        // Solo el autor ve cuándo vence y si puede renovarla.
        expiresAt: isAuthor ? post.expiresAt : null,
        canRenew:
          isAuthor &&
          post.status === CommunityPostStatus.OPEN &&
          renewableNow(post.expiresAt),
        whatsapp,
        comments: comments.map((c) => ({
          id: c.id,
          body: c.body,
          createdAt: c.createdAt,
          authorId: c.authorId,
          authorName: publicName(c.author.firstName),
          authorTier: helpfulTier(helpful.get(c.authorId) ?? 0),
          helpful: c.helpful,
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
        _count: POST_COUNTS,
      },
    });
    return {
      data: rows.map((p) => ({
        ...this.shape(p),
        reviewReason: p.reviewReason,
        expiresAt: p.expiresAt,
        canRenew:
          p.status === CommunityPostStatus.OPEN && renewableNow(p.expiresAt),
      })),
    };
  }

  /**
   * «Yo también»: suma (o quita) el interés de un vecino en un pedido o aviso
   * ajeno que sigue abierto. Se avisa al autor solo en hitos (1, 5, 10…).
   */
  async setInterest(userId: string, postId: string, on: boolean) {
    await this.assertEnabled();
    const post = await this.prisma.communityPost.findUnique({
      where: { id: postId },
      select: {
        id: true,
        authorId: true,
        type: true,
        status: true,
        title: true,
        expiresAt: true,
      },
    });
    if (
      !post ||
      post.status !== CommunityPostStatus.OPEN ||
      post.expiresAt <= new Date()
    )
      throw new NotFoundException('Esta publicación ya no está disponible.');
    if (!INTEREST_TYPES.includes(post.type))
      throw new BadRequestException(
        'En este tipo de publicación no se puede sumar un «yo también».'
      );
    if (post.authorId === userId)
      throw new BadRequestException('Es tu propia publicación.');

    let created = false;
    if (on) {
      const res = await this.prisma.communityPostInterest.createMany({
        data: [{ postId, userId }],
        skipDuplicates: true,
      });
      created = res.count > 0;
    } else {
      await this.prisma.communityPostInterest.deleteMany({
        where: { postId, userId },
      });
    }
    const count = await this.prisma.communityPostInterest.count({
      where: { postId },
    });
    if (created && INTEREST_MILESTONES.includes(count)) {
      const title = 'Más vecinos dijeron «yo también»';
      const message = `${count} ${count === 1 ? 'vecino dijo' : 'vecinos dijeron'} «yo también» en «${post.title}».`;
      const link = `/nexo/${post.id}`;
      Promise.resolve()
        .then(async () => {
          // Sumar, quitar y volver a sumar no repite el mismo aviso.
          const already = await this.prisma.notification.findFirst({
            where: { userId: post.authorId, link, title, message },
            select: { id: true },
          });
          if (already) return;
          await this.notifications.createForUser(post.authorId, {
            type: NotificationType.ACTIVITY,
            title,
            message,
            color: 'blue',
            link,
          });
        })
        .catch(() => undefined);
    }
    return { data: { interested: on, count } };
  }

  /**
   * Alarga una publicación que está por vencer (o venció hace poco) por otro
   * período completo de su tipo. Solo si sigue activa: lo que está en revisión,
   * resuelto o retirado no se revive. La ventana evita extenderla de golpe cada día.
   */
  async renew(userId: string, postId: string) {
    await this.assertEnabled();
    const post = await this.prisma.communityPost.findUnique({
      where: { id: postId },
      select: {
        id: true,
        authorId: true,
        type: true,
        status: true,
        expiresAt: true,
      },
    });
    if (!post) throw new NotFoundException('Esta publicación no existe.');
    if (post.authorId !== userId)
      throw new ForbiddenException('Solo su autor puede hacer esto.');
    if (post.status !== CommunityPostStatus.OPEN)
      throw new BadRequestException(
        'Solo se pueden renovar publicaciones activas.'
      );
    if (!renewableNow(post.expiresAt)) {
      throw new BadRequestException(
        post.expiresAt.getTime() > Date.now()
          ? `Todavía le queda tiempo: podrás renovarla cuando falten ${RENEW_BEFORE_DAYS} días o menos.`
          : 'Esta publicación venció hace mucho: publícala de nuevo.'
      );
    }
    const expiresAt = expiryFor(post.type);
    await this.prisma.communityPost.update({
      where: { id: postId },
      data: { expiresAt },
    });
    return { data: { id: postId, expiresAt } };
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
    if (flagged) {
      const zone = await this.prisma.communityPost.findUnique({
        where: { id: postId },
        select: { municipality: true, parish: true },
      });
      if (zone)
        this.notifyCaptains(
          zone.municipality,
          zone.parish,
          'un comentario dudoso'
        );
    }

    if (!flagged)
      this.notifyReplies(userId, post, dto.body).catch(() => undefined);
    return { data: { id: comment.id, inReview: flagged } };
  }

  /**
   * Avisa a quien publicó y a quienes ya comentaron antes (la conversación sigue).
   * La campana siempre guarda el aviso; el correo/Telegram se manda una sola vez
   * por publicación cada 10 minutos para no llenar el chat de quien recibe varias.
   */
  private async notifyReplies(
    commenterId: string,
    post: { id: string; title: string; authorId: string },
    body: string
  ) {
    const commenter = await this.prisma.user.findUnique({
      where: { id: commenterId },
      select: { firstName: true },
    });
    const name = publicName(commenter?.firstName);
    const link = `/nexo/${post.id}`;
    const previous = await this.prisma.communityComment.findMany({
      where: {
        postId: post.id,
        hidden: false,
        authorId: { notIn: [commenterId, post.authorId] },
      },
      distinct: ['authorId'],
      select: { authorId: true },
      take: MAX_THREAD_ALERTS,
    });
    const targets = [
      ...(post.authorId !== commenterId
        ? [{ userId: post.authorId, author: true }]
        : []),
      ...previous.map((c) => ({ userId: c.authorId, author: false })),
    ];
    const since = new Date(Date.now() - REPLY_ALERT_WINDOW_MS);
    await Promise.all(
      targets.map(async (t) => {
        const recent = await this.prisma.notification.findFirst({
          where: { userId: t.userId, link, createdAt: { gt: since } },
          select: { id: true },
        });
        await this.notifications.createForUser(
          t.userId,
          {
            type: NotificationType.ACTIVITY,
            title: t.author
              ? 'Respondieron tu publicación'
              : 'También respondieron donde comentaste',
            message: `${name} en «${post.title}»: «${snippet(body)}»`,
            color: 'blue',
            link,
          },
          { telegram: !recent }
        );
      })
    );
  }

  /**
   * Cierra la publicación. Al cerrarla el autor puede agradecer a quienes le
   * ayudaron (`thanksCommentIds`): sus respuestas quedan como «me ayudó» y se
   * les avisa. Es opcional: sin eso se cierra igual que siempre.
   */
  async resolve(
    userId: string,
    postId: string,
    thanksCommentIds: string[] = []
  ) {
    const post = await this.ownPost(userId, postId);
    if (post.status === CommunityPostStatus.REMOVED)
      throw new NotFoundException('Esta publicación ya no existe.');
    const ids = [...new Set(thanksCommentIds)];
    // Se valida antes de cerrar: si algo no cuadra no queda cerrada a medias.
    const helpers = ids.length
      ? await this.prisma.communityComment.findMany({
          where: {
            id: { in: ids },
            postId,
            hidden: false,
            authorId: { not: userId },
          },
          select: { id: true, authorId: true, helpful: true },
        })
      : [];
    if (helpers.length !== ids.length)
      throw new BadRequestException(
        'Solo puedes agradecer respuestas de esta publicación que no sean tuyas.'
      );
    await this.prisma.communityPost.update({
      where: { id: postId },
      data: { status: CommunityPostStatus.RESOLVED },
    });
    const fresh = helpers.filter((h) => !h.helpful);
    if (fresh.length) {
      await this.prisma.communityComment.updateMany({
        where: { id: { in: fresh.map((h) => h.id) } },
        data: { helpful: true },
      });
      this.thankHelpers(userId, post, [
        ...new Set(fresh.map((h) => h.authorId)),
      ]);
    }
    return {
      data: {
        id: postId,
        status: CommunityPostStatus.RESOLVED,
        thanked: new Set(helpers.map((h) => h.authorId)).size,
      },
    };
  }

  /** Avisa a quienes ayudaron que el vecino cerró su publicación agradeciéndoles. Nunca bloquea. */
  private thankHelpers(
    authorId: string,
    post: { id: string; title: string },
    helperIds: string[]
  ) {
    Promise.resolve()
      .then(async () => {
        const author = await this.prisma.user.findUnique({
          where: { id: authorId },
          select: { firstName: true },
        });
        await Promise.allSettled(
          helperIds.map((id) =>
            this.notifications.createForUser(
              id,
              {
                type: NotificationType.ACTIVITY,
                title: '¡Te dieron las gracias!',
                message: `${publicName(author?.firstName)} resolvió «${post.title}» y dijo que le ayudaste. ¡Gracias, vecino!`,
                color: 'green',
                link: `/nexo/${post.id}`,
              },
              { telegram: true }
            )
          )
        );
      })
      .catch(() => undefined);
  }

  async removeOwn(userId: string, postId: string) {
    await this.ownPost(userId, postId);
    const gone = await this.prisma.communityPost.findUnique({
      where: { id: postId },
      select: { photos: true },
    });
    void removeCommunityPhotos(gone?.photos ?? []);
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
      select: { id: true, authorId: true, status: true, title: true },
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
        const zone = await this.prisma.communityPost.findUnique({
          where: { id: dto.postId },
          select: { municipality: true, parish: true },
        });
        if (zone)
          this.notifyCaptains(
            zone.municipality,
            zone.parish,
            `${count} reportes de vecinos`
          );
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

  // ── Vecino útil ──────────────────────────────────────────────────────────

  /** Cuántas veces marcaron como «me ayudó» a cada vecino. */
  private async helpfulCounts(userIds: string[]): Promise<Map<string, number>> {
    const ids = [...new Set(userIds)];
    if (!ids.length) return new Map();
    const rows = await this.prisma.communityComment.groupBy({
      by: ['authorId'],
      where: { authorId: { in: ids }, helpful: true },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.authorId, r._count._all]));
  }

  /** El autor de una publicación marca (o desmarca) una respuesta como «me ayudó». */
  async setHelpful(userId: string, commentId: string, helpful: boolean) {
    await this.assertEnabled();
    const comment = await this.prisma.communityComment.findUnique({
      where: { id: commentId },
      select: {
        id: true,
        authorId: true,
        helpful: true,
        hidden: true,
        post: { select: { id: true, authorId: true, title: true } },
      },
    });
    if (!comment || comment.hidden)
      throw new NotFoundException('Este comentario no existe.');
    if (comment.post.authorId !== userId)
      throw new ForbiddenException(
        'Solo quien publicó puede marcar qué respuesta le ayudó.'
      );
    if (comment.authorId === userId)
      throw new BadRequestException('No puedes marcar tu propia respuesta.');
    if (comment.helpful !== helpful) {
      await this.prisma.communityComment.update({
        where: { id: commentId },
        data: { helpful },
      });
      if (helpful) {
        Promise.resolve()
          .then(() =>
            this.notifications.createForUser(
              comment.authorId,
              {
                type: NotificationType.ACTIVITY,
                title: '¡Tu respuesta ayudó!',
                message: `Marcaron tu respuesta en «${comment.post.title}» como «me ayudó». ¡Gracias, vecino!`,
                color: 'green',
                link: `/nexo/${comment.post.id}`,
              },
              { telegram: true }
            )
          )
          .catch(() => undefined);
      }
    }
    return { data: { id: commentId, helpful } };
  }

  // ── Vecinos: perfil y seguidos ───────────────────────────────────────────

  async neighbor(id: string, viewer?: { id: string } | null) {
    await this.assertEnabled();
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        firstName: true,
        municipality: true,
        parish: true,
        createdAt: true,
        isActive: true,
      },
    });
    if (!user || !user.isActive)
      throw new NotFoundException('No encontramos a este vecino.');
    const [helpful, followers, posts, following] = await Promise.all([
      this.helpfulCounts([id]),
      this.prisma.communityFollow.count({ where: { followedId: id } }),
      this.prisma.communityPost.findMany({
        where: { authorId: id, ...this.visibleWhere() },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          author: { select: { firstName: true } },
          _count: POST_COUNTS,
        },
      }),
      viewer && viewer.id !== id
        ? this.prisma.communityFollow.findUnique({
            where: {
              followerId_followedId: { followerId: viewer.id, followedId: id },
            },
            select: { id: true },
          })
        : null,
    ]);
    const helpfulCount = helpful.get(id) ?? 0;
    return {
      data: {
        id: user.id,
        name: publicName(user.firstName),
        municipality: user.municipality,
        parish: user.parish,
        memberSince: user.createdAt,
        helpfulCount,
        tier: helpfulTier(helpfulCount),
        followers,
        isMe: viewer?.id === id,
        following: !!following,
        posts: posts.map((p) => this.shape(p)),
      },
    };
  }

  async follow(userId: string, targetId: string) {
    await this.assertEnabled();
    if (userId === targetId)
      throw new BadRequestException('No puedes seguirte a ti mismo.');
    const target = await this.prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true, isActive: true },
    });
    if (!target || !target.isActive)
      throw new NotFoundException('No encontramos a este vecino.');
    const count = await this.prisma.communityFollow.count({
      where: { followerId: userId },
    });
    if (count >= MAX_FOLLOWING)
      throw new BadRequestException(
        `Puedes seguir hasta ${MAX_FOLLOWING} vecinos. Deja de seguir a alguien para añadir otro.`
      );
    await this.prisma.communityFollow
      .create({ data: { followerId: userId, followedId: targetId } })
      .catch((e) => {
        if (e?.code !== 'P2002') throw e; // ya lo seguías
      });
    return { data: { following: true } };
  }

  async unfollow(userId: string, targetId: string) {
    await this.prisma.communityFollow.deleteMany({
      where: { followerId: userId, followedId: targetId },
    });
    return { data: { following: false } };
  }

  /** Publicaciones de los vecinos que sigues. */
  async followingFeed(userId: string, cursor?: string) {
    if (!(await this.isEnabled()))
      return { enabled: false, data: [], nextCursor: null };
    const rows = await this.prisma.communityPost.findMany({
      where: {
        ...this.visibleWhere(),
        author: { communityFollowers: { some: { followerId: userId } } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: FEED_PAGE + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        author: { select: { firstName: true } },
        _count: POST_COUNTS,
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

  /** Avisa (dentro de la app) a quienes siguen a este vecino. Nunca bloquea. */
  private notifyFollowers(authorId: string, postId: string, title: string) {
    Promise.resolve()
      .then(async () => {
        const [author, followers] = await Promise.all([
          this.prisma.user.findUnique({
            where: { id: authorId },
            select: { firstName: true },
          }),
          this.prisma.communityFollow.findMany({
            where: { followedId: authorId },
            select: { followerId: true },
            take: MAX_FOLLOWER_ALERTS,
          }),
        ]);
        await Promise.all(
          followers.map((f) =>
            this.notifications.createForUser(f.followerId, {
              type: NotificationType.ACTIVITY,
              title: `${publicName(author?.firstName)} publicó en Nexo`,
              message: title,
              color: 'blue',
              link: `/nexo/${postId}`,
            })
          )
        );
      })
      .catch(() => undefined);
  }

  // ── Moderación (administración) ──────────────────────────────────────────

  private zoneWhere(zones: readonly Zone[]): Prisma.CommunityPostWhereInput {
    return {
      OR: zones.map((z) => ({
        municipality: z.municipality,
        ...(z.parish ? { parish: z.parish } : {}),
      })),
    };
  }

  /** Sin `zones` ve todo (administración); con zonas, solo las de un capitán. */
  async moderationQueue(zones?: readonly Zone[]) {
    const captain = !!zones;
    const [posts, comments] = await Promise.all([
      this.prisma.communityPost.findMany({
        where: {
          status: CommunityPostStatus.REVIEW,
          ...(zones ? this.zoneWhere(zones) : {}),
        },
        orderBy: { createdAt: 'asc' },
        take: 100,
        include: {
          author: { select: { firstName: true, lastName: true } },
          _count: { select: { reports: true } },
        },
      }),
      this.prisma.communityComment.findMany({
        where: {
          hidden: true,
          ...(zones ? { post: this.zoneWhere(zones) } : {}),
        },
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
          // Un capitán es un vecino: ve solo el primer nombre, no el apellido.
          authorName: captain
            ? publicName(p.author.firstName)
            : `${p.author.firstName} ${p.author.lastName}`.trim(),
        })),
        comments: comments.map((c) => ({
          id: c.id,
          postId: c.postId,
          body: c.body,
          createdAt: c.createdAt,
          reports: c._count.reports,
          authorName: captain
            ? publicName(c.author.firstName)
            : `${c.author.firstName} ${c.author.lastName}`.trim(),
        })),
      },
    };
  }

  async moderatePost(
    adminId: string,
    postId: string,
    action: 'APPROVE' | 'REMOVE',
    reason?: string,
    zones?: readonly Zone[]
  ) {
    const post = await this.prisma.communityPost.findUnique({
      where: { id: postId },
      select: {
        id: true,
        status: true,
        authorId: true,
        title: true,
        body: true,
        photos: true,
        municipality: true,
        parish: true,
      },
    });
    if (!post) throw new NotFoundException('Esta publicación no existe.');
    if (zones)
      this.assertCaptainMayModerate(
        adminId,
        post,
        zones,
        post.status === CommunityPostStatus.REVIEW
      );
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
      // Recién ahora se hace visible: ahí es cuando les sirve a quienes guardaron una alerta.
      if (post.status === CommunityPostStatus.REVIEW)
        this.alerts.notifyNewPost({
          id: post.id,
          title: post.title,
          body: post.body,
          municipality: post.municipality,
          parish: post.parish,
          authorId: post.authorId,
        });
    }
    await this.audit.log({
      userId: adminId,
      action: 'UPDATE',
      module: 'community',
      entityId: postId,
      summary: approve
        ? 'Publicación de Nexo aprobada'
        : 'Publicación de Nexo retirada',
      details: {
        reason: reason ?? null,
        previousStatus: post.status,
        ...(zones ? { byCaptain: true } : {}),
      },
    });
    if (!approve) {
      void removeCommunityPhotos(post.photos ?? []);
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
    action: 'APPROVE' | 'REMOVE',
    zones?: readonly Zone[]
  ) {
    const comment = await this.prisma.communityComment.findUnique({
      where: { id: commentId },
      select: {
        id: true,
        authorId: true,
        hidden: true,
        post: { select: { municipality: true, parish: true } },
      },
    });
    if (!comment) throw new NotFoundException('Este comentario no existe.');
    if (zones)
      this.assertCaptainMayModerate(
        adminId,
        { authorId: comment.authorId, ...comment.post },
        zones,
        comment.hidden
      );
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
      details: zones ? { byCaptain: true } : {},
    });
    return { data: { id: commentId } };
  }

  // ── Capitanes de zona ────────────────────────────────────────────────────

  private assertCaptainMayModerate(
    captainId: string,
    item: { authorId: string; municipality: string; parish: string | null },
    zones: readonly Zone[],
    inQueue: boolean
  ) {
    // Fuera de su zona se responde como si no existiera: no revela contenido ajeno.
    if (!inCaptainZone(item, zones))
      throw new NotFoundException('No encontramos este contenido en tu zona.');
    if (!inQueue)
      throw new BadRequestException(
        'Solo puedes decidir sobre lo que está en revisión.'
      );
    if (item.authorId === captainId)
      throw new ForbiddenException(
        'No puedes moderar tu propio contenido: otro capitán o la administración lo revisará.'
      );
  }

  /** Zonas que modera este usuario (vacío si no es capitán). */
  async captainZones(userId: string): Promise<Zone[]> {
    const rows = await this.prisma.communityCaptain.findMany({
      where: { userId },
      select: { municipality: true, parish: true },
    });
    return rows;
  }

  private async requireCaptain(userId: string): Promise<Zone[]> {
    await this.assertEnabled();
    const zones = await this.captainZones(userId);
    if (!zones.length)
      throw new ForbiddenException('No eres capitán de ninguna zona.');
    return zones;
  }

  async captainMe(userId: string) {
    return { data: { zones: await this.captainZones(userId) } };
  }

  async captainQueue(userId: string) {
    const zones = await this.requireCaptain(userId);
    const queue = await this.moderationQueue(zones);
    return { data: { ...queue.data, zones } };
  }

  async captainModeratePost(
    userId: string,
    postId: string,
    action: 'APPROVE' | 'REMOVE',
    reason?: string
  ) {
    const zones = await this.requireCaptain(userId);
    return this.moderatePost(userId, postId, action, reason, zones);
  }

  async captainModerateComment(
    userId: string,
    commentId: string,
    action: 'APPROVE' | 'REMOVE'
  ) {
    const zones = await this.requireCaptain(userId);
    return this.moderateComment(userId, commentId, action, zones);
  }

  /** Avisa a los capitanes de la zona que hay algo por revisar. Nunca bloquea. */
  private notifyCaptains(
    municipality: string,
    parish: string | null,
    reason: string
  ) {
    Promise.resolve()
      .then(async () => {
        const captains = await this.prisma.communityCaptain.findMany({
          where: {
            municipality,
            parish: { in: ['', parish ?? ''] },
          },
          select: { userId: true },
          take: MAX_CAPTAIN_ALERTS,
        });
        await Promise.all(
          captains.map((c) =>
            this.notifications.createForUser(
              c.userId,
              {
                type: NotificationType.ACTIVITY,
                title: 'Algo espera tu revisión en Nexo',
                message: `Hay contenido en revisión en tu zona (${reason}).`,
                color: 'amber',
                link: '/nexo/capitan',
              },
              { telegram: true }
            )
          )
        );
      })
      .catch(() => undefined);
  }

  async listCaptains() {
    const rows = await this.prisma.communityCaptain.findMany({
      orderBy: [{ municipality: 'asc' }, { createdAt: 'asc' }],
      take: 200,
      include: {
        user: { select: { firstName: true, lastName: true, email: true } },
      },
    });
    return {
      data: rows.map((r) => ({
        id: r.id,
        municipality: r.municipality,
        parish: r.parish,
        createdAt: r.createdAt,
        name: `${r.user.firstName} ${r.user.lastName}`.trim(),
        email: r.user.email,
      })),
    };
  }

  async addCaptain(
    adminId: string,
    dto: { email: string; municipality: string; parish?: string }
  ) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
      select: { id: true, isActive: true, phoneVerifiedAt: true },
    });
    if (!user || !user.isActive)
      throw new NotFoundException('No hay un usuario activo con ese correo.');
    if (!user.phoneVerifiedAt)
      throw new BadRequestException(
        'El capitán debe tener el teléfono verificado.'
      );
    const municipality = dto.municipality.trim();
    const parish = (dto.parish ?? '').trim();
    const row = await this.prisma.communityCaptain
      .create({
        data: { userId: user.id, municipality, parish, createdById: adminId },
      })
      .catch((e) => {
        if (e?.code === 'P2002')
          throw new ConflictException('Ya es capitán de esa zona.');
        throw e;
      });
    await this.audit.log({
      userId: adminId,
      action: 'CREATE',
      module: 'community',
      entityId: row.id,
      summary: 'Capitán de zona de Nexo designado',
      details: { captainId: user.id, municipality, parish },
    });
    Promise.resolve()
      .then(() =>
        this.notifications.createForUser(
          user.id,
          {
            type: NotificationType.ACTIVITY,
            title: 'Ahora eres capitán de zona en Nexo',
            message: `Revisarás lo que quede en revisión en ${parish ? `${parish}, ` : ''}${municipality}. Solo decides sobre contenido ajeno de tu zona.`,
            color: 'green',
            link: '/nexo/capitan',
          },
          { telegram: true }
        )
      )
      .catch(() => undefined);
    return { data: { id: row.id } };
  }

  async removeCaptain(adminId: string, id: string) {
    const row = await this.prisma.communityCaptain.findUnique({
      where: { id },
      select: { id: true, userId: true, municipality: true, parish: true },
    });
    if (!row) throw new NotFoundException('Este capitán ya no existe.');
    await this.prisma.communityCaptain.delete({ where: { id } });
    await this.audit.log({
      userId: adminId,
      action: 'DELETE',
      module: 'community',
      entityId: id,
      summary: 'Capitán de zona de Nexo retirado',
      details: {
        captainId: row.userId,
        municipality: row.municipality,
        parish: row.parish,
      },
    });
    return { data: { id } };
  }

  // ── Métricas del piloto ──────────────────────────────────────────────────

  /**
   * Lo que decide si Nexo funciona en una zona: ¿los pedidos reciben respuesta,
   * qué tan rápido, y la gente vuelve a publicar? Ventana en días (7 a 90).
   */
  async metrics(days = 28, municipality?: string) {
    const windowDays = Math.min(90, Math.max(7, Math.floor(days) || 28));
    const since = new Date(Date.now() - windowDays * DAY_MS);
    const zone = municipality ? { municipality } : {};
    const posts = await this.prisma.communityPost.findMany({
      where: { createdAt: { gt: since }, status: { not: 'REMOVED' }, ...zone },
      select: { id: true, type: true, authorId: true, createdAt: true },
      take: 5000,
    });
    const needs = posts.filter((p) => p.type === CommunityPostType.NEED);
    const replies = needs.length
      ? await this.prisma.communityComment.findMany({
          where: { postId: { in: needs.map((n) => n.id) }, hidden: false },
          select: { postId: true, authorId: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        })
      : [];
    const authorOf = new Map(needs.map((n) => [n.id, n.authorId]));
    const startOf = new Map(needs.map((n) => [n.id, n.createdAt.getTime()]));
    const firstReply = new Map<string, number>();
    for (const r of replies) {
      if (r.authorId === authorOf.get(r.postId)) continue; // responderse a sí mismo no cuenta
      if (!firstReply.has(r.postId))
        firstReply.set(r.postId, r.createdAt.getTime());
    }
    const minutes = [...firstReply.entries()].map(([id, t]) =>
      Math.max(0, Math.round((t - (startOf.get(id) ?? t)) / 60_000))
    );
    const perAuthor = new Map<string, number>();
    for (const p of posts)
      perAuthor.set(p.authorId, (perAuthor.get(p.authorId) ?? 0) + 1);
    const authors = perAuthor.size;
    const repeatAuthors = [...perAuthor.values()].filter((n) => n >= 2).length;
    const [reports, helpfulMarks, pendingReview] = await Promise.all([
      this.prisma.communityReport.count({
        where: {
          createdAt: { gt: since },
          ...(municipality
            ? {
                OR: [
                  { post: { municipality } },
                  { comment: { post: { municipality } } },
                ],
              }
            : {}),
        },
      }),
      this.prisma.communityComment.count({
        where: {
          helpful: true,
          createdAt: { gt: since },
          ...(municipality ? { post: { municipality } } : {}),
        },
      }),
      this.prisma.communityPost.count({
        where: { status: CommunityPostStatus.REVIEW, ...zone },
      }),
    ]);
    const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
    return {
      data: {
        windowDays,
        municipality: municipality ?? null,
        posts: posts.length,
        authors,
        repeatAuthors,
        repeatRate: pct(repeatAuthors, authors),
        needPosts: needs.length,
        needAnswered: firstReply.size,
        answerRate: pct(firstReply.size, needs.length),
        medianFirstReplyMin: median(minutes),
        reports,
        reportsPer100Posts: posts.length
          ? Math.round((reports / posts.length) * 1000) / 10
          : 0,
        helpfulMarks,
        pendingReview,
      },
    };
  }
}
