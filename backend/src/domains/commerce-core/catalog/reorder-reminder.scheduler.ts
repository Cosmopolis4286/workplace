import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationsService } from '../../engagement/notifications/notifications.service';
import {
  HabitOrder,
  MIN_DAYS_BETWEEN_REMINDERS,
  dueReorder,
} from './reorder-cadence.util';

const DAY = 24 * 60 * 60 * 1000;
// Solo se mira el último tramo: un hábito de hace meses ya no cuenta.
const LOOKBACK_DAYS = 150;
const MAX_ORDERS_SCANNED = 5000;
const MAX_REMINDERS_PER_RUN = 300;

/**
 * Propone repetir el pedido a quien suele comprar en una tienda con cierto
 * ritmo (ej. cada ~2 semanas) y ya le toca. Un aviso por persona cada pocos
 * días, una sola vez por pedido, y solo si no volvió a pedir. Llega por la
 * bandeja/push y por Telegram (respeta sus preferencias de avisos).
 */
@Injectable()
export class ReorderReminderScheduler {
  private readonly logger = new Logger(ReorderReminderScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService
  ) {}

  // 10:00 en Caracas (UTC-4): hora de planear la compra, no de madrugada.
  @Cron('0 14 * * *')
  async handleReminders() {
    try {
      const n = await this.sendReminders();
      if (n > 0) this.logger.log(`Recordatorios de recompra enviados: ${n}`);
    } catch (error) {
      this.logger.error('Reorder reminders failed:', error);
    }
  }

  /** Devuelve cuántas personas recibieron el aviso. */
  async sendReminders(now = new Date()): Promise<number> {
    const since = new Date(now.getTime() - LOOKBACK_DAYS * DAY);
    const rows = await this.prisma.catalogOrder.findMany({
      where: { requesterId: { not: null }, createdAt: { gte: since } },
      select: {
        id: true,
        requesterId: true,
        commerceId: true,
        commerceName: true,
        status: true,
        createdAt: true,
        reorderReminderSentAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: MAX_ORDERS_SCANNED,
    });
    if (rows.length === 0) return 0;

    const byBuyerStore = new Map<string, typeof rows>();
    const lastReminder = new Map<string, number>();
    for (const r of rows) {
      const key = `${r.requesterId}:${r.commerceId}`;
      byBuyerStore.set(key, [...(byBuyerStore.get(key) ?? []), r]);
      if (r.reorderReminderSentAt) {
        const at = r.reorderReminderSentAt.getTime();
        const prev = lastReminder.get(r.requesterId!) ?? 0;
        if (at > prev) lastReminder.set(r.requesterId!, at);
      }
    }

    // Candidatos: el pedido a repetir de cada (persona, tienda) a la que le toca.
    const candidates: {
      requesterId: string;
      commerceId: string;
      commerceName: string;
      orderId: string;
      daysSince: number;
    }[] = [];
    for (const [key, orders] of byBuyerStore) {
      const due = dueReorder(orders as HabitOrder[], now);
      if (!due) continue;
      const target = orders.find((o) => o.id === due.orderId)!;
      if (target.reorderReminderSentAt) continue; // ya se le avisó de este pedido
      const [requesterId, commerceId] = key.split(':');
      const recent = lastReminder.get(requesterId);
      if (recent && now.getTime() - recent < MIN_DAYS_BETWEEN_REMINDERS * DAY) {
        continue;
      }
      candidates.push({
        requesterId,
        commerceId,
        commerceName: target.commerceName,
        orderId: due.orderId,
        daysSince: due.daysSince,
      });
    }
    if (candidates.length === 0) return 0;

    // Tiendas que ya no venden (ocultas o con la cuenta suspendida) no se recomiendan.
    const [stores, buyers] = await Promise.all([
      this.prisma.commerce.findMany({
        where: {
          id: { in: [...new Set(candidates.map((c) => c.commerceId))] },
          isPublic: true,
          user: { isActive: true },
        },
        select: { id: true, userId: true },
      }),
      this.prisma.user.findMany({
        where: {
          id: { in: [...new Set(candidates.map((c) => c.requesterId))] },
          isActive: true,
        },
        select: { id: true },
      }),
    ]);
    const storeOwner = new Map(stores.map((s) => [s.id, s.userId]));
    const activeBuyers = new Set(buyers.map((b) => b.id));

    // Una persona, un aviso por corrida: el de la tienda con más días sin pedir.
    const perBuyer = new Map<string, (typeof candidates)[number]>();
    for (const c of candidates) {
      if (!storeOwner.has(c.commerceId) || !activeBuyers.has(c.requesterId))
        continue;
      if (storeOwner.get(c.commerceId) === c.requesterId) continue;
      const prev = perBuyer.get(c.requesterId);
      if (!prev || c.daysSince > prev.daysSince) perBuyer.set(c.requesterId, c);
    }

    let sent = 0;
    for (const c of [...perBuyer.values()].slice(0, MAX_REMINDERS_PER_RUN)) {
      // Reserva atómica: dos corridas a la vez no avisan dos veces.
      const claimed = await this.prisma.catalogOrder.updateMany({
        where: { id: c.orderId, reorderReminderSentAt: null },
        data: { reorderReminderSentAt: now },
      });
      if (claimed.count !== 1) continue;
      await this.notifications
        .notifyReorderReminder(c.requesterId, {
          storeName: c.commerceName,
          daysSince: c.daysSince,
          orderId: c.orderId,
        })
        .then(() => {
          sent++;
        })
        .catch((e) =>
          this.logger.warn(`Recordatorio de recompra falló: ${String(e)}`)
        );
    }
    return sent;
  }
}
