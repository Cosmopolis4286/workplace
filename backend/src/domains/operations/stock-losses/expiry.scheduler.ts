import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { NotificationType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  NOTIFICATIONS_FACADE,
  type NotificationsFacade,
} from '../../engagement/notifications/notifications.facade';
import { StockLossesService } from './stock-losses.service';

export const EXPIRY_ALERT_TITLE = '⏳ Productos por vencer';
const REPEAT_AFTER_MS = 20 * 60 * 60 * 1000;
const MAX_COMMERCES = 500;

/**
 * Cada mañana avisa a los comercios que tienen productos vencidos o por vencer
 * (con stock). No retira nada solo: qué se hace con ellos (rebajar, regalar,
 * registrar la merma) lo decide el dueño.
 */
@Injectable()
export class ExpiryScheduler {
  private readonly logger = new Logger(ExpiryScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly losses: StockLossesService,
    @Inject(NOTIFICATIONS_FACADE)
    private readonly notifications: NotificationsFacade
  ) {}

  // 7:30 en Caracas.
  @Cron('30 11 * * *')
  async handle() {
    try {
      const n = await this.sendAlerts();
      if (n > 0) this.logger.log(`Avisos de vencimiento enviados: ${n}`);
    } catch (error) {
      this.logger.error('Expiry alerts failed:', error);
    }
  }

  async sendAlerts(now = new Date()): Promise<number> {
    const rows = await this.prisma.product.findMany({
      where: { expiresAt: { not: null }, stock: { gt: 0 } },
      distinct: ['commerceId'],
      select: { commerceId: true },
      take: MAX_COMMERCES,
    });
    if (rows.length === 0) return 0;
    const commerces = await this.prisma.commerce.findMany({
      where: {
        id: { in: rows.map((r) => r.commerceId) },
        user: { isActive: true },
      },
      select: { id: true, userId: true },
    });
    const recent = await this.prisma.notification.findMany({
      where: {
        userId: { in: commerces.map((c) => c.userId) },
        title: EXPIRY_ALERT_TITLE,
        createdAt: { gte: new Date(now.getTime() - REPEAT_AFTER_MS) },
      },
      select: { userId: true },
    });
    const already = new Set(recent.map((r) => r.userId));

    let sent = 0;
    for (const c of commerces) {
      if (already.has(c.userId)) continue;
      const { data } = await this.losses.expiringFor(c.id, now);
      if (data.length === 0) continue;
      already.add(c.userId);
      const expired = data.filter((d) => d.state === 'EXPIRED').length;
      const soon = data.length - expired;
      const parts = [
        expired > 0
          ? `${expired} ya ${expired === 1 ? 'venció' : 'vencieron'}`
          : null,
        soon > 0
          ? `${soon} ${soon === 1 ? 'vence' : 'vencen'} en 3 días o menos`
          : null,
      ].filter(Boolean);
      await this.notifications
        .createForUser(c.userId, {
          type: NotificationType.INVENTORY,
          title: EXPIRY_ALERT_TITLE,
          message: `${parts.join(' y ')}. El más urgente: ${data[0].name}. Rebájalo, véndelo primero o registra la merma.`,
          link: '/mermas',
          metadata: { count: data.length },
        })
        .catch(() => undefined);
      sent++;
    }
    return sent;
  }
}
