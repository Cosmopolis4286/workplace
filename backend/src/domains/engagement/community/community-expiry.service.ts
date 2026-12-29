import { Inject, Injectable, Logger } from '@nestjs/common';
import { CommunityPostStatus, NotificationType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { RedisService } from '../../../redis/redis.service';
import {
  NOTIFICATIONS_FACADE,
  type NotificationsFacade,
} from '../notifications/notifications.facade';
import { COMMUNITY_SETTING_KEY } from './community.service';
import { EXPIRY_REMINDER_TYPES } from './community.util';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_REMINDERS = 500;
const LOCK_TTL_SECONDS = 3 * 24 * 60 * 60;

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
}
