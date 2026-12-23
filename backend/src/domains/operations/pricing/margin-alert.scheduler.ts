import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { NotificationType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  NOTIFICATIONS_FACADE,
  type NotificationsFacade,
} from '../../engagement/notifications/notifications.facade';
import { PriceGuardService } from './price-guard.service';

export const MARGIN_ALERT_TITLE = '📉 Tus precios se quedaron atrás';
const DAY = 24 * 60 * 60 * 1000;
// Un aviso por semana: más seguido se vuelve ruido.
const REPEAT_AFTER_DAYS = 6;
const MAX_COMMERCES = 500;

/**
 * Cada lunes avisa a los comercios que tienen productos con el precio por
 * debajo de lo que cuesta reponerlos con su margen mínimo. El ajuste lo decide
 * el dueño: la app no cambia precios sola.
 */
@Injectable()
export class MarginAlertScheduler {
  private readonly logger = new Logger(MarginAlertScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly priceGuard: PriceGuardService,
    @Inject(NOTIFICATIONS_FACADE)
    private readonly notifications: NotificationsFacade
  ) {}

  // Lunes 9:10 en Caracas.
  @Cron('10 13 * * 1')
  async handle() {
    try {
      const n = await this.sendAlerts();
      if (n > 0) this.logger.log(`Avisos de margen enviados: ${n}`);
    } catch (error) {
      this.logger.error('Margin alerts failed:', error);
    }
  }

  /** Devuelve a cuántos comercios se avisó. */
  async sendAlerts(now = new Date()): Promise<number> {
    // Solo comercios que compran: sin compras no hay costo de reposición real.
    const withPurchases = await this.prisma.purchase.findMany({
      distinct: ['commerceId'],
      select: { commerceId: true },
      take: MAX_COMMERCES,
    });
    if (withPurchases.length === 0) return 0;

    const commerces = await this.prisma.commerce.findMany({
      where: {
        id: { in: withPurchases.map((p) => p.commerceId) },
        user: { isActive: true },
      },
      select: { id: true, userId: true },
    });
    const recent = await this.prisma.notification.findMany({
      where: {
        userId: { in: commerces.map((c) => c.userId) },
        title: MARGIN_ALERT_TITLE,
        createdAt: { gte: new Date(now.getTime() - REPEAT_AFTER_DAYS * DAY) },
      },
      select: { userId: true },
    });
    const already = new Set(recent.map((r) => r.userId));

    let sent = 0;
    for (const c of commerces) {
      if (already.has(c.userId)) continue;
      const { data } = await this.priceGuard.getMarginAlerts(c.id);
      // Solo los que se calculan con compras reales: el costo cargado a mano
      // puede estar viejo y daría falsas alarmas.
      const real = data.filter((r) => r.usingReplacementCost);
      if (real.length === 0) continue;
      already.add(c.userId); // un dueño con varias tiendas recibe un solo aviso
      await this.notifications
        .createForUser(c.userId, {
          type: NotificationType.ACTIVITY,
          title: MARGIN_ALERT_TITLE,
          message: `${real.length} ${real.length === 1 ? 'producto' : 'productos'} con el precio por debajo de lo que cuesta reponerlo (${real[0].name} es el más desfasado). Revísalos en Compras.`,
          link: '/purchases?tab=margins',
          metadata: { count: real.length },
        })
        .catch(() => undefined);
      sent++;
    }
    return sent;
  }
}
