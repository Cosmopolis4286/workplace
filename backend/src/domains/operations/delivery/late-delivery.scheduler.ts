import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DeliveryStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationsService } from '../../engagement/notifications/notifications.service';
import {
  STALE_AFTER_HOURS,
  UNASSIGNED_AFTER_MIN,
  lateKind,
} from './late-delivery.util';

const MAX_PER_RUN = 200;

/**
 * Avisa de las entregas que se atascan, una sola vez cada tipo por entrega:
 *  - sin repartidor tras unos minutos → al comercio, para que la asigne o
 *    espere a que alguien la tome;
 *  - en curso pasado su tiempo previsto → al comercio y, si tiene cuenta, al
 *    cliente (para que no tenga que adivinar).
 */
@Injectable()
export class LateDeliveryScheduler {
  private readonly logger = new Logger(LateDeliveryScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES, { name: 'late-deliveries' })
  async handle() {
    try {
      const n = await this.check();
      if (n > 0) this.logger.log(`Avisos de entregas demoradas: ${n}`);
    } catch (error) {
      this.logger.error('Late delivery check failed:', error);
    }
  }

  /** Devuelve cuántos avisos se mandaron. */
  async check(now = new Date()): Promise<number> {
    const rows = await this.prisma.delivery.findMany({
      where: {
        status: {
          in: [
            DeliveryStatus.PENDING,
            DeliveryStatus.ASSIGNED,
            DeliveryStatus.PICKING_UP,
            DeliveryStatus.IN_TRANSIT,
          ],
        },
        createdAt: {
          gte: new Date(now.getTime() - STALE_AFTER_HOURS * 3_600_000),
          lte: new Date(now.getTime() - UNASSIGNED_AFTER_MIN * 60_000),
        },
        OR: [{ unassignedAlertSentAt: null }, { lateAlertSentAt: null }],
      },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        createdAt: true,
        estimatedTime: true,
        driverId: true,
        commerceId: true,
        customerUserId: true,
        unassignedAlertSentAt: true,
        lateAlertSentAt: true,
        commerce: { select: { name: true } },
        driver: { select: { name: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: MAX_PER_RUN,
    });

    let sent = 0;
    for (const d of rows) {
      const kind = lateKind(d, now);
      if (!kind) continue;
      try {
        // Compuerta atómica: dos instancias del cron (o dos pasadas) no
        // avisan dos veces, y una entrega que cambió de estado entre la
        // lectura y ahora no se avisa.
        const claimed = await this.prisma.delivery.updateMany({
          where:
            kind === 'UNASSIGNED'
              ? {
                  id: d.id,
                  status: DeliveryStatus.PENDING,
                  driverId: null,
                  unassignedAlertSentAt: null,
                }
              : {
                  id: d.id,
                  status: d.status,
                  lateAlertSentAt: null,
                },
          data:
            kind === 'UNASSIGNED'
              ? { unassignedAlertSentAt: now }
              : { lateAlertSentAt: now },
        });
        if (claimed.count !== 1) continue;
        sent++;

        if (kind === 'UNASSIGNED') {
          this.notifications
            .notifyDeliveryUnassigned(d.commerceId, {
              orderNumber: d.orderNumber,
              minutes: Math.floor(
                (now.getTime() - d.createdAt.getTime()) / 60_000
              ),
            })
            .catch(() => null);
        } else {
          this.notifications
            .notifyDeliveryDelayed(d.commerceId, {
              orderNumber: d.orderNumber,
              driverName: d.driver?.name ?? null,
            })
            .catch(() => null);
          if (d.customerUserId) {
            this.notifications
              .notifyCustomerDeliveryDelayed(d.customerUserId, {
                deliveryId: d.id,
                orderNumber: d.orderNumber,
                commerceName: d.commerce.name,
              })
              .catch(() => null);
          }
        }
      } catch (err) {
        this.logger.warn(
          `No se pudo avisar la entrega ${d.id}: ${(err as Error).message}`
        );
      }
    }
    return sent;
  }
}
