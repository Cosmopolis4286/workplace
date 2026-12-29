import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CommunityPostStatus,
  CommunityPostType,
  NotificationType,
} from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { RedisService } from '../../../redis/redis.service';
import {
  NOTIFICATIONS_FACADE,
  type NotificationsFacade,
} from '../notifications/notifications.facade';
import { COMMUNITY_SETTING_KEY } from './community.service';
import {
  EXPIRY_REMINDER_TYPES,
  SEEKING_AFTER_HOURS,
  SEEKING_MAX_DAYS,
} from './community.util';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_REMINDERS = 500;
const LOCK_TTL_SECONDS = 3 * 24 * 60 * 60;
const SEEKING_LOCK_TTL_SECONDS = (SEEKING_MAX_DAYS + 2) * 24 * 60 * 60;
const MAX_CAPTAINS_PER_POST = 10;

/**
 * Recordatorio de vencimiento: al autor de una publicación que vence en las
 * próximas 24 horas se le pregunta si sigue vigente, con el enlace donde puede
 * renovarla o cerrarla. Así Nexo no se llena de cosas viejas. Un candado por
 * publicación en Redis evita avisar dos veces si el proceso corre repetido.
 */
@Injectable()
export class CommunityExpiryService {
  private readonly logger = new Logger(CommunityExpiryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    @Inject(NOTIFICATIONS_FACADE)
    private readonly notifications: NotificationsFacade
  ) {}

  /** Cuántos recordatorios se enviaron. */
  async remindExpiring(now = new Date()): Promise<number> {
    const setting = await this.prisma.platformSetting.findUnique({
      where: { key: COMMUNITY_SETTING_KEY },
      select: { value: true },
    });
    if (setting?.value !== true) return 0;

    const posts = await this.prisma.communityPost.findMany({
      where: {
        status: CommunityPostStatus.OPEN,
        type: { in: EXPIRY_REMINDER_TYPES },
        expiresAt: { gt: now, lte: new Date(now.getTime() + DAY_MS) },
      },
      take: MAX_REMINDERS,
      select: { id: true, authorId: true, title: true },
    });

    let sent = 0;
    for (const p of posts) {
      const claimed = await this.redis.setNx(
        `community:expiry-reminder:${p.id}`,
        LOCK_TTL_SECONDS,
        '1'
      );
      if (!claimed) continue;
      try {
        await this.notifications.createForUser(p.authorId, {
          type: NotificationType.ACTIVITY,
          title: '¿Todavía te sirve tu publicación?',
          message: `«${p.title}» vence mañana. Renuévala si sigue vigente o ciérrala si ya se resolvió.`,
          link: `/nexo/${p.id}`,
          color: 'amber',
        });
        sent++;
      } catch (e) {
        await this.redis.del(`community:expiry-reminder:${p.id}`);
        this.logger.warn(`No se pudo avisar del vencimiento de ${p.id}: ${e}`);
      }
    }
    return sent;
  }

  /**
   * «Se busca»: a un pedido que lleva 48 h sin ninguna respuesta se le da un
   * empujón, una sola vez: al autor para que lo mejore o lo comparta, y a los
   * capitanes de su zona para que lo muevan entre los vecinos. Devuelve cuántos
   * pedidos se atendieron.
   */
  async nudgeSeeking(now = new Date()): Promise<number> {
    const setting = await this.prisma.platformSetting.findUnique({
      where: { key: COMMUNITY_SETTING_KEY },
      select: { value: true },
    });
    if (setting?.value !== true) return 0;

    const posts = await this.prisma.communityPost.findMany({
      where: {
        status: CommunityPostStatus.OPEN,
        type: CommunityPostType.NEED,
        expiresAt: { gt: now },
        createdAt: {
          lte: new Date(now.getTime() - SEEKING_AFTER_HOURS * 3_600_000),
          gt: new Date(now.getTime() - SEEKING_MAX_DAYS * DAY_MS),
        },
        comments: { none: { hidden: false } },
      },
      take: MAX_REMINDERS,
      select: {
        id: true,
        authorId: true,
        title: true,
        municipality: true,
        parish: true,
      },
    });

    let nudged = 0;
    for (const p of posts) {
      const key = `community:seeking-nudge:${p.id}`;
      const claimed = await this.redis.setNx(
        key,
        SEEKING_LOCK_TTL_SECONDS,
        '1'
      );
      if (!claimed) continue;
      try {
        await this.notifications.createForUser(
          p.authorId,
          {
            type: NotificationType.ACTIVITY,
            title: 'Tu pedido sigue sin respuesta',
            message: `Nadie ha respondido «${p.title}» todavía. Ya aparece como «Se busca»: agrega un detalle o compártelo por WhatsApp para que llegue a más vecinos.`,
            link: `/nexo/${p.id}`,
            color: 'amber',
          },
          { telegram: true }
        );
        const captains = await this.prisma.communityCaptain.findMany({
          where: {
            municipality: p.municipality,
            parish: { in: ['', p.parish ?? ''] },
            userId: { not: p.authorId },
          },
          select: { userId: true },
          take: MAX_CAPTAINS_PER_POST,
        });
        await Promise.all(
          captains.map((c) =>
            this.notifications
              .createForUser(c.userId, {
                type: NotificationType.ACTIVITY,
                title: 'Un vecino lleva 2 días sin respuesta',
                message: `«${p.title}» sigue sin respuesta en tu zona. ¿Conoces a alguien que pueda ayudar?`,
                link: `/nexo/${p.id}`,
                color: 'amber',
              })
              .catch(() => undefined)
          )
        );
        nudged++;
      } catch (e) {
        await this.redis.del(key);
        this.logger.warn(
          `No se pudo avisar del pedido sin respuesta ${p.id}: ${e}`
        );
      }
    }
    return nudged;
  }
}
