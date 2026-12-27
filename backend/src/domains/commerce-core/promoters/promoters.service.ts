import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AuditAction,
  NotificationType,
  PromoterConsentMethod,
  PromoterLink,
  PromoterLinkStatus,
  PromoterStatus,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import {
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { RedisService } from '../../../redis/redis.service';
import {
  AUDIT_FACADE,
  type AuditFacade,
} from '../../identity-access/audit/audit.facade';
import { MessangiSmsProvider } from '../../identity-access/auth/messangi-sms.provider';
import {
  NOTIFICATIONS_FACADE,
  type NotificationsFacade,
} from '../../engagement/notifications/notifications.facade';
import { detectPromoterAlerts } from './promoter-alerts.util';
import { normalizeVenezuelanPhone } from '../../../common/utils/phone.util';
import {
  AppointPromoterDto,
  CreatePromoterCommerceDto,
  RequestPromoterLinkDto,
} from './dto/promoter.dto';

export const PROMOTER_AUDIT_MODULE = 'promoter';
export const PROMOTER_ACTION_PREFIX = '[PROMOTER_ACTION]';
export const PROMOTER_REVERTED_PREFIX = '[PROMOTER_REVERTED]';

export type PromoterActionKind =
  | 'category_created'
  | 'product_created'
  | 'product_updated'
  | 'stock_updated'
  | 'status_toggled';
export const LINK_TTL_DAYS = 90;
export const CODE_TTL_MINUTES = 10;
export const MAX_CODE_ATTEMPTS = 5;
export const MAX_ACTIVE_LINKS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class PromotersService {
  private readonly logger = new Logger(PromotersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly config: ConfigService,
    @Inject(AUDIT_FACADE) private readonly audit: AuditFacade,
    private readonly sms: MessangiSmsProvider,
    @Inject(NOTIFICATIONS_FACADE)
    private readonly notifications: NotificationsFacade
  ) {}

  // ─── Admin: designar y suspender ─────────────────────────────────────────

  async appoint(adminId: string, dto: AppointPromoterDto) {
    const user = await this.prisma.user.findFirst({
      where: { email: { equals: dto.email.trim(), mode: 'insensitive' } },
      select: { id: true, isActive: true, pendingClaim: true, email: true },
    });
    if (!user || !user.isActive || user.pendingClaim) {
      throw new NotFoundException('Usuario no encontrado o inactivo');
    }
    const profile = await this.prisma.promoterProfile.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        locality: dto.locality.trim(),
        notes: dto.notes?.trim() || null,
        appointedById: adminId,
      },
      update: {
        locality: dto.locality.trim(),
        notes: dto.notes?.trim() || null,
        status: PromoterStatus.ACTIVE,
      },
    });
    this.audit.log({
      userId: adminId,
      action: AuditAction.CREATE,
      module: PROMOTER_AUDIT_MODULE,
      entityId: profile.id,
      summary: `[PROMOTER_APPOINTED] ${user.email} → ${profile.locality}`,
      details: { promoterUserId: user.id, locality: profile.locality },
    });
    return profile;
  }

  async setStatus(adminId: string, promoterId: string, status: PromoterStatus) {
    const profile = await this.prisma.promoterProfile.findUnique({
      where: { id: promoterId },
    });
    if (!profile) throw new NotFoundException('Promotor no encontrado');
    const updated = await this.prisma.$transaction(async (tx) => {
      // Suspender cierra de inmediato todos sus vínculos: nada queda abierto.
      if (status === PromoterStatus.SUSPENDED) {
        await tx.promoterLink.updateMany({
          where: {
            promoterId,
            status: {
              in: [PromoterLinkStatus.ACTIVE, PromoterLinkStatus.PENDING],
            },
          },
          data: {
            status: PromoterLinkStatus.REVOKED,
            revokedAt: new Date(),
            revokedById: adminId,
            revokeReason: 'Promotor suspendido',
            codeHash: null,
          },
        });
      }
      return tx.promoterProfile.update({
        where: { id: promoterId },
        data: { status },
      });
    });
    this.audit.log({
      userId: adminId,
      action: AuditAction.UPDATE,
      module: PROMOTER_AUDIT_MODULE,
      entityId: promoterId,
      summary: `[PROMOTER_${status}] promotor ${promoterId}`,
      details: { promoterUserId: profile.userId, status },
    });
    return updated;
  }

  async listForAdmin() {
    const profiles = await this.prisma.promoterProfile.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        _count: { select: { commerces: true } },
      },
    });
    if (profiles.length === 0) return [];
    const ids = profiles.map((p) => p.id);
    const since = new Date(Date.now() - 30 * DAY_MS);
    const [linkCounts, actions, weekLogs] = await Promise.all([
      this.prisma.promoterLink.groupBy({
        by: ['promoterId', 'status'],
        where: { promoterId: { in: ids } },
        _count: { _all: true },
        orderBy: { promoterId: 'asc' },
      }),
      this.prisma.auditLog.groupBy({
        by: ['userId'],
        where: {
          module: PROMOTER_AUDIT_MODULE,
          action: {
            in: [AuditAction.CREATE, AuditAction.UPDATE, AuditAction.DELETE],
          },
          summary: { startsWith: '[PROMOTER_ACTION]' },
          createdAt: { gte: since },
          userId: { in: profiles.map((p) => p.userId) },
        },
        _count: { _all: true },
        orderBy: { userId: 'asc' },
      }),
      // Acciones de la semana para detectar uso anómalo (ver promoter-alerts.util).
      this.prisma.auditLog.findMany({
        where: {
          module: PROMOTER_AUDIT_MODULE,
          summary: { startsWith: PROMOTER_ACTION_PREFIX },
          createdAt: { gte: new Date(Date.now() - 7 * DAY_MS) },
        },
        select: { createdAt: true, details: true },
        orderBy: { createdAt: 'desc' },
        take: 5000,
      }),
    ]);
    const alertsByPromoter = detectPromoterAlerts(
      weekLogs.flatMap((l) => {
        const d = (l.details ?? {}) as Record<string, any>;
        return d.promoterId
          ? [
              {
                promoterId: d.promoterId as string,
                createdAt: l.createdAt,
                kind: d.kind as string | undefined,
                before: d.before,
                after: d.after,
              },
            ]
          : [];
      })
    );
    const actionsByUser = new Map(
      actions.map((a) => [a.userId, a._count._all])
    );
    return profiles.map((p) => {
      const count = (status: PromoterLinkStatus) =>
        linkCounts.find((l) => l.promoterId === p.id && l.status === status)
          ?._count._all ?? 0;
      return {
        id: p.id,
        user: p.user,
        locality: p.locality,
        status: p.status,
        createdAt: p.createdAt,
        alerts: alertsByPromoter.get(p.id) ?? [],
        stats: {
          commercesCreated: p._count.commerces,
          activeLinks: count(PromoterLinkStatus.ACTIVE),
          pendingLinks: count(PromoterLinkStatus.PENDING),
          actionsLast30d: actionsByUser.get(p.userId) ?? 0,
        },
      };
    });
  }

  // ─── Promotor ────────────────────────────────────────────────────────────

  /** Perfil de promotor ACTIVO del usuario; 403 si no es promotor o está suspendido. */
  async requirePromoter(userId: string) {
    const profile = await this.prisma.promoterProfile.findUnique({
      where: { userId },
    });
    if (!profile || profile.status !== PromoterStatus.ACTIVE) {
      throw new ForbiddenException('No eres promotor activo');
    }
    return profile;
  }

  async me(userId: string) {
    const profile = await this.requirePromoter(userId);
    return {
      id: profile.id,
      locality: profile.locality,
      status: profile.status,
      maxActiveLinks: MAX_ACTIVE_LINKS,
    };
  }

  async listLinks(userId: string) {
    const profile = await this.requirePromoter(userId);
    const links = await this.prisma.promoterLink.findMany({
      where: { promoterId: profile.id },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        commerce: { select: { id: true, name: true, slug: true } },
        owner: {
          select: { firstName: true, lastName: true, pendingClaim: true },
        },
      },
    });
    const now = new Date();
    return links.map((l) => ({
      id: l.id,
      status: this.effectiveStatus(l, now),
      consentMethod: l.consentMethod,
      consentedAt: l.consentedAt,
      expiresAt: l.expiresAt,
      createdAt: l.createdAt,
      commerce: l.commerce,
      owner: {
        name: `${l.owner.firstName} ${l.owner.lastName}`.trim(),
        hasAccount: !l.owner.pendingClaim,
      },
    }));
  }

  /**
   * Alta de un comercio cuyo dueño aún no tiene cuenta. Se crea una cuenta
   * "pendiente de reclamar" (sin credenciales utilizables) y un vínculo PENDING:
   * nada se puede operar hasta que el dueño confirme con el código que llega a
   * su teléfono. El promotor queda atribuido como quien dio de alta el comercio.
   */
  async createCommerce(userId: string, dto: CreatePromoterCommerceDto) {
    const promoter = await this.requirePromoter(userId);
    await this.assertCapacity(promoter.id);
    const phone = normalizeVenezuelanPhone(dto.ownerPhone);

    const existing = await this.prisma.user.findFirst({
      where: { phone },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(
        'Ese teléfono ya tiene una cuenta. Vincula su comercio existente en lugar de crear uno nuevo'
      );
    }

    // Contraseña aleatoria que nadie conoce y correo no enrutable: la cuenta no
    // puede iniciar sesión hasta que el dueño la reclame.
    const password = await bcrypt.hash(randomBytes(32).toString('hex'), 12);
    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: `pendiente-${randomUUID()}@reclamar.workplace.invalid`,
          password,
          firstName: dto.ownerFirstName.trim(),
          lastName: dto.ownerLastName.trim(),
          phone,
          pendingClaim: true,
          municipality: dto.municipality?.trim() || null,
        },
        select: { id: true },
      });
      const commerce = await tx.commerce.create({
        data: {
          userId: user.id,
          name: dto.businessName.trim(),
          ...(dto.sector && { sector: dto.sector }),
          phone,
          municipality: dto.municipality?.trim() || null,
          createdByPromoterId: promoter.id,
        },
        select: { id: true },
      });
      const link = await tx.promoterLink.create({
        data: {
          promoterId: promoter.id,
          commerceId: commerce.id,
          ownerId: user.id,
        },
      });
      return { link, commerceId: commerce.id };
    });

    this.audit.log({
      userId,
      action: AuditAction.CREATE,
      module: PROMOTER_AUDIT_MODULE,
      entityId: created.commerceId,
      summary: `[PROMOTER_ACTION] Comercio "${dto.businessName.trim()}" creado por promotor`,
      details: this.auditDetails(promoter.id, created.link, {
        kind: 'commerce_created',
      }),
    });
    const sent = await this.issueCode(
      created.link.id,
      phone,
      userId,
      dto.businessName
    );
    return {
      linkId: created.link.id,
      commerceId: created.commerceId,
      codeSent: sent,
    };
  }

  /** Pide autorización sobre un comercio que ya existe (por slug o teléfono del dueño). */
  async requestLink(userId: string, dto: RequestPromoterLinkDto) {
    const promoter = await this.requirePromoter(userId);
    if (!dto.slug && !dto.ownerPhone) {
      throw new BadRequestException(
        'Indica el slug de la tienda o el teléfono del dueño'
      );
    }
    const commerce = await this.prisma.commerce.findFirst({
      where: dto.slug
        ? { slug: dto.slug }
        : { user: { phone: normalizeVenezuelanPhone(dto.ownerPhone!) } },
      select: {
        id: true,
        name: true,
        userId: true,
        user: { select: { phone: true, pendingClaim: true, isActive: true } },
      },
    });
    if (!commerce || !commerce.user.isActive) {
      throw new NotFoundException('No encontramos ese comercio');
    }

    const now = new Date();
    const open = await this.prisma.promoterLink.findFirst({
      where: {
        promoterId: promoter.id,
        commerceId: commerce.id,
        OR: [
          { status: PromoterLinkStatus.PENDING },
          { status: PromoterLinkStatus.ACTIVE, expiresAt: { gt: now } },
        ],
      },
      select: { id: true, status: true },
    });
    if (open) {
      throw new ConflictException(
        open.status === PromoterLinkStatus.ACTIVE
          ? 'Ya tienes autorización vigente sobre este comercio'
          : 'Ya hay una solicitud pendiente para este comercio'
      );
    }
    await this.assertCapacity(promoter.id);

    const link = await this.prisma.promoterLink.create({
      data: {
        promoterId: promoter.id,
        commerceId: commerce.id,
        ownerId: commerce.userId,
      },
    });
    this.audit.log({
      userId,
      action: AuditAction.CREATE,
      module: PROMOTER_AUDIT_MODULE,
      entityId: commerce.id,
      summary: `[PROMOTER_LINK_REQUESTED] ${commerce.name}`,
      details: this.auditDetails(promoter.id, link),
    });

    // Dos vías de consentimiento: aceptar dentro de su cuenta, o dictar el
    // código que llega a su teléfono.
    if (!commerce.user.pendingClaim) {
      await this.notifications
        .createForUser(commerce.userId, {
          type: NotificationType.SYSTEM,
          title: '🤝 Un promotor pide ayudarte con tu negocio',
          message: `Un promotor de WorkPlace quiere administrar "${commerce.name}" contigo. Acepta solo si lo conoces; puedes quitarle el acceso cuando quieras.`,
          link: '/promotores',
          metadata: { promoterLinkId: link.id },
        })
        .catch(() => {});
    }
    const codeSent = commerce.user.phone
      ? await this.issueCode(
          link.id,
          commerce.user.phone,
          userId,
          commerce.name
        )
      : false;
    return { linkId: link.id, codeSent };
  }

  async resendCode(userId: string, linkId: string) {
    const promoter = await this.requirePromoter(userId);
    const link = await this.prisma.promoterLink.findFirst({
      where: {
        id: linkId,
        promoterId: promoter.id,
        status: PromoterLinkStatus.PENDING,
      },
      include: {
        commerce: { select: { name: true } },
        owner: { select: { phone: true } },
      },
    });
    if (!link || !link.owner.phone) {
      throw new NotFoundException('Solicitud no encontrada');
    }
    const throttle = await this.redis.incrWithExpire(
      `promoter-code:resend:${link.id}`,
      60
    );
    if (throttle > 1) {
      throw new BadRequestException(
        'Espera un minuto antes de pedir otro código'
      );
    }
    const sent = await this.issueCode(
      link.id,
      link.owner.phone,
      userId,
      link.commerce.name
    );
    return { codeSent: sent };
  }

  /** El dueño le dicta al promotor el código que recibió: eso es el consentimiento. */
  async confirmWithCode(userId: string, linkId: string, code: string) {
    const promoter = await this.requirePromoter(userId);
    const link = await this.prisma.promoterLink.findFirst({
      where: {
        id: linkId,
        promoterId: promoter.id,
        status: PromoterLinkStatus.PENDING,
      },
    });
    if (!link || !link.codeHash || !link.codeExpiresAt) {
      throw new BadRequestException(
        'El código venció o no existe. Pide uno nuevo'
      );
    }
    if (link.codeExpiresAt < new Date()) {
      throw new BadRequestException('El código venció. Pide uno nuevo');
    }
    if (link.codeAttempts >= MAX_CODE_ATTEMPTS) {
      throw new BadRequestException(
        'Demasiados intentos. Pide un código nuevo'
      );
    }
    const ok = this.codeMatches(link, code);
    if (!ok) {
      await this.prisma.promoterLink.update({
        where: { id: link.id },
        data: { codeAttempts: { increment: 1 } },
      });
      throw new BadRequestException('Código incorrecto');
    }
    return this.activate(
      link,
      PromoterConsentMethod.PHONE_CODE,
      userId,
      promoter.id
    );
  }

  // ─── Dueño ───────────────────────────────────────────────────────────────

  async listForOwner(ownerId: string) {
    const links = await this.prisma.promoterLink.findMany({
      where: { ownerId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        commerce: { select: { name: true } },
        promoter: {
          select: {
            locality: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });
    const now = new Date();
    return links.map((l) => ({
      id: l.id,
      status: this.effectiveStatus(l, now),
      commerceName: l.commerce.name,
      promoterName:
        `${l.promoter.user.firstName} ${l.promoter.user.lastName}`.trim(),
      locality: l.promoter.locality,
      consentedAt: l.consentedAt,
      expiresAt: l.expiresAt,
      createdAt: l.createdAt,
    }));
  }

  /**
   * Quién dio de alta cada comercio del dueño. Es un dato histórico: sigue
   * visible aunque el acceso se haya quitado o vencido, para que el dueño sepa
   * a quién preguntar por cómo quedó registrado su negocio.
   */
  async registeredByForOwner(ownerId: string) {
    const commerces = await this.prisma.commerce.findMany({
      where: { userId: ownerId, createdByPromoterId: { not: null } },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        name: true,
        createdAt: true,
        createdByPromoter: {
          select: {
            locality: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });
    return commerces
      .filter((c) => c.createdByPromoter)
      .map((c) => ({
        commerceId: c.id,
        commerceName: c.name,
        registeredAt: c.createdAt,
        promoterName:
          `${c.createdByPromoter!.user.firstName} ${c.createdByPromoter!.user.lastName}`.trim(),
        locality: c.createdByPromoter!.locality,
      }));
  }

  /** El dueño acepta dentro de su cuenta. Solo él puede hacerlo. */
  async acceptInApp(ownerId: string, linkId: string) {
    const link = await this.prisma.promoterLink.findFirst({
      where: { id: linkId, ownerId, status: PromoterLinkStatus.PENDING },
      include: {
        promoter: { select: { id: true, userId: true, status: true } },
      },
    });
    if (!link || link.promoter.status !== PromoterStatus.ACTIVE) {
      throw new NotFoundException('Solicitud no encontrada');
    }
    return this.activate(
      link,
      PromoterConsentMethod.IN_APP,
      ownerId,
      link.promoter.id
    );
  }

  /** Revoca el vínculo. Pueden hacerlo el dueño, el promotor o un admin. */
  async revoke(
    actor: { id: string; role: string },
    linkId: string,
    reason?: string
  ) {
    const link = await this.prisma.promoterLink.findFirst({
      where: {
        id: linkId,
        status: { in: [PromoterLinkStatus.PENDING, PromoterLinkStatus.ACTIVE] },
      },
      include: { promoter: { select: { id: true, userId: true } } },
    });
    const isAdmin = actor.role === 'ADMIN' || actor.role === 'SUPERADMIN';
    if (
      !link ||
      (!isAdmin &&
        link.ownerId !== actor.id &&
        link.promoter.userId !== actor.id)
    ) {
      throw new NotFoundException('Vínculo no encontrado');
    }
    const updated = await this.prisma.promoterLink.update({
      where: { id: link.id },
      data: {
        status: PromoterLinkStatus.REVOKED,
        revokedAt: new Date(),
        revokedById: actor.id,
        revokeReason: reason?.trim() || null,
        codeHash: null,
      },
    });
    this.audit.log({
      userId: actor.id,
      action: AuditAction.DELETE,
      module: PROMOTER_AUDIT_MODULE,
      entityId: link.commerceId,
      summary: `[PROMOTER_LINK_REVOKED] vínculo ${link.id}`,
      details: this.auditDetails(link.promoter.id, link, {
        reason: reason?.trim(),
      }),
    });
    return updated;
  }

  // ─── Pieza que usarán las acciones de catálogo (siguiente paso) ──────────

  /**
   * Autoriza una acción del promotor sobre un comercio: promotor ACTIVO y
   * vínculo ACTIVO y vigente. Devuelve el dueño en cuyo nombre se actúa.
   */
  async assertActiveLink(promoterUserId: string, commerceId: string) {
    const promoter = await this.requirePromoter(promoterUserId);
    const link = await this.prisma.promoterLink.findFirst({
      where: {
        promoterId: promoter.id,
        commerceId,
        status: PromoterLinkStatus.ACTIVE,
        expiresAt: { gt: new Date() },
      },
    });
    if (!link) {
      throw new ForbiddenException(
        'No tienes autorización vigente sobre este comercio'
      );
    }
    return { promoterId: promoter.id, linkId: link.id, ownerId: link.ownerId };
  }

  /** Deja constancia de una acción hecha por el promotor en nombre del dueño. */
  recordAction(params: {
    promoterUserId: string;
    promoterId: string;
    linkId: string;
    commerceId: string;
    ownerId: string;
    action: AuditAction;
    /** Tipo de acción: lo usa la línea de tiempo del dueño para saber si se puede revertir. */
    kind: PromoterActionKind;
    summary: string;
    before?: unknown;
    after?: unknown;
    ip?: string;
    userAgent?: string;
  }) {
    return this.audit.log({
      userId: params.promoterUserId,
      action: params.action,
      module: PROMOTER_AUDIT_MODULE,
      entityId: params.commerceId,
      summary: `${PROMOTER_ACTION_PREFIX} ${params.summary}`,
      details: {
        promoterId: params.promoterId,
        linkId: params.linkId,
        commerceId: params.commerceId,
        ownerId: params.ownerId,
        kind: params.kind,
        before: params.before,
        after: params.after,
      },
      ip: params.ip,
      userAgent: params.userAgent,
    });
  }

  // ─── Internos ────────────────────────────────────────────────────────────

  private effectiveStatus(
    link: Pick<PromoterLink, 'status' | 'expiresAt'>,
    now: Date
  ): PromoterLinkStatus | 'EXPIRED' {
    return link.status === PromoterLinkStatus.ACTIVE &&
      link.expiresAt &&
      link.expiresAt <= now
      ? 'EXPIRED'
      : link.status;
  }

  private auditDetails(
    promoterId: string,
    link: Pick<PromoterLink, 'id' | 'commerceId' | 'ownerId'>,
    extra: Record<string, unknown> = {}
  ) {
    return {
      promoterId,
      linkId: link.id,
      commerceId: link.commerceId,
      ownerId: link.ownerId,
      ...extra,
    };
  }

  private async assertCapacity(promoterId: string) {
    const open = await this.prisma.promoterLink.count({
      where: {
        promoterId,
        OR: [
          { status: PromoterLinkStatus.PENDING },
          { status: PromoterLinkStatus.ACTIVE, expiresAt: { gt: new Date() } },
        ],
      },
    });
    if (open >= MAX_ACTIVE_LINKS) {
      throw new BadRequestException(
        `Alcanzaste el máximo de ${MAX_ACTIVE_LINKS} comercios simultáneos`
      );
    }
  }

  private async activate(
    link: PromoterLink,
    method: PromoterConsentMethod,
    actorId: string,
    promoterId: string
  ) {
    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const active = await tx.promoterLink.update({
        where: { id: link.id },
        data: {
          status: PromoterLinkStatus.ACTIVE,
          consentMethod: method,
          consentedAt: now,
          expiresAt: new Date(now.getTime() + LINK_TTL_DAYS * DAY_MS),
          codeHash: null,
          codeExpiresAt: null,
          codeAttempts: 0,
        },
      });
      // Recibir y dictar el código desde el propio teléfono del dueño prueba
      // que ese número es suyo; no lo confirma el promotor, lo confirma el SMS.
      if (method === PromoterConsentMethod.PHONE_CODE) {
        await tx.user.updateMany({
          where: {
            id: link.ownerId,
            phoneVerifiedAt: null,
            pendingClaim: true,
          },
          data: { phoneVerifiedAt: now },
        });
      }
      return active;
    });
    this.audit.log({
      userId: actorId,
      action: AuditAction.UPDATE,
      module: PROMOTER_AUDIT_MODULE,
      entityId: link.commerceId,
      summary: `[PROMOTER_LINK_ACTIVATED] consentimiento ${method}`,
      details: this.auditDetails(promoterId, link, { method }),
    });
    if (method === PromoterConsentMethod.PHONE_CODE) {
      await this.notifications
        .createForUser(link.ownerId, {
          type: NotificationType.SYSTEM,
          title: '🤝 Un promotor administra tu negocio',
          message: `Autorizaste a un promotor hasta el ${updated.expiresAt?.toLocaleDateString('es-VE')}. Puedes ver lo que hace y quitarle el acceso cuando quieras.`,
          link: '/promotores',
        })
        .catch(() => {});
    }
    return {
      id: updated.id,
      status: updated.status,
      expiresAt: updated.expiresAt,
    };
  }

  private codeDigest(linkId: string, code: string): string | null {
    const secret = this.config.get<string>('PHONE_OTP_SECRET');
    if (!secret) return null;
    return createHmac('sha256', secret)
      .update(`${linkId}:${code}`)
      .digest('hex');
  }

  private codeMatches(link: PromoterLink, code: string): boolean {
    const expected = this.codeDigest(link.id, code);
    if (!expected || !link.codeHash) return false;
    const a = Buffer.from(expected);
    const b = Buffer.from(link.codeHash);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /** Si el SMS de consentimiento puede salir (sin revelar credenciales). */
  smsStatus() {
    return { configured: this.sms.isConfigured() };
  }

  /**
   * Prueba de entrega real: manda un SMS al teléfono de quien administra, para
   * comprobar el proveedor antes de salir a campo.
   */
  async sendTestSms(adminUserId: string) {
    if (!this.sms.isConfigured()) {
      return { sent: false, reason: 'NOT_CONFIGURED' as const };
    }
    const admin = await this.prisma.user.findUnique({
      where: { id: adminUserId },
      select: { phone: true },
    });
    if (!admin?.phone) {
      throw new BadRequestException(
        'Tu cuenta no tiene un teléfono registrado para recibir la prueba'
      );
    }
    try {
      await this.sms.send({
        to: admin.phone,
        text: 'WorkPlace: prueba del SMS de consentimiento de promotores. Si lo recibiste, la entrega funciona.',
        externalId: `wp-promoter-test-${randomUUID()}`,
        clientId: adminUserId,
      });
      return { sent: true, reason: null };
    } catch {
      this.logger.warn('Falló el SMS de prueba del modo promotor');
      return { sent: false, reason: 'PROVIDER_ERROR' as const };
    }
  }

  /** Genera el código, lo guarda hasheado y lo manda por SMS. false si no se pudo entregar. */
  private async issueCode(
    linkId: string,
    phone: string,
    promoterUserId: string,
    businessName: string
  ): Promise<boolean> {
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const digest = this.codeDigest(linkId, code);
    if (!digest) return false;
    await this.prisma.promoterLink.update({
      where: { id: linkId },
      data: {
        codeHash: digest,
        codeExpiresAt: new Date(Date.now() + CODE_TTL_MINUTES * 60_000),
        codeAttempts: 0,
      },
    });
    try {
      await this.sms.send({
        to: phone,
        text: `WorkPlace: un promotor quiere ayudarte con "${businessName.slice(0, 40)}". Tu codigo: ${code}. Dalo solo si lo conoces. Vence en ${CODE_TTL_MINUTES} min.`,
        externalId: `wp-promoter-${randomUUID()}`,
        clientId: promoterUserId,
      });
      return true;
    } catch {
      this.logger.warn('No se pudo entregar el SMS del código de promotor');
      return false;
    }
  }
}
