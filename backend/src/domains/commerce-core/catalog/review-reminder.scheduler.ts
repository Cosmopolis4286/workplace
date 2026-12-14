import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { NotificationType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationsService } from '../../engagement/notifications/notifications.service';

const HOUR = 60 * 60 * 1000;
// Se espera un día tras cerrar el pedido (que el comprador ya haya probado lo
// que compró) y se deja de insistir pasadas dos semanas.
const WAIT_MS = 24 * HOUR;
const GIVE_UP_MS = 14 * 24 * HOUR;
const BATCH = 200;

/**
 * Pide una reseña, una sola vez, al comprador de un pedido cerrado. Así las
 * reseñas verificadas no dependen de que el cliente se acuerde solo. No
 * insiste: un pedido se avisa una vez, y si el comprador ya reseñó la tienda o
 * ya se le avisó por otro pedido de la misma tienda, no se le escribe.
 */
@Injectable()
export class ReviewReminderScheduler {
  private readonly logger = new Logger(ReviewReminderScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService
  ) {}

  @Cron('17 * * * *')
  async handleReminders() {
    try {
      const n = await this.sendReminders();
      if (n > 0) this.logger.log(`Recordatorios de reseña enviados: ${n}`);
    } catch (error) {
      this.logger.error('Review reminders failed:', error);
    }
  }

  /** Devuelve cuántos compradores recibieron el aviso. */
  async sendReminders(now = new Date()): Promise<number> {
    const ready = new Date(now.getTime() - WAIT_MS);
    const since = new Date(now.getTime() - GIVE_UP_MS);
    const window = { gte: since, lte: ready };

    const orders = await this.prisma.catalogOrder.findMany({
      where: {
        status: 'CLOSED',
        requesterId: { not: null },
        reviewReminderSentAt: null,
        OR: [
          { statusUpdatedAt: window },
          { statusUpdatedAt: null, createdAt: window },
        ],
      },
      select: { id: true, requesterId: true, commerceId: true },
      orderBy: { createdAt: 'asc' },
      take: BATCH,
    });
    if (orders.length === 0) return 0;

    const requesterIds = [...new Set(orders.map((o) => o.requesterId!))];
    const commerceIds = [...new Set(orders.map((o) => o.commerceId))];
    const [commerces, reviews, alreadyReminded] = await Promise.all([
      this.prisma.commerce.findMany({
        where: { id: { in: commerceIds } },
        select: {
          id: true,
          name: true,
          userId: true,
          user: { select: { username: true } },
        },
      }),
      this.prisma.review.findMany({
        where: { authorId: { in: requesterIds } },
        select: { authorId: true, targetId: true },
      }),
      this.prisma.catalogOrder.findMany({
        where: {
          requesterId: { in: requesterIds },
          commerceId: { in: commerceIds },
          reviewReminderSentAt: { not: null },
        },
        select: { requesterId: true, commerceId: true },
      }),
    ]);
    const commerceById = new Map(commerces.map((c) => [c.id, c]));
    const reviewed = new Set(reviews.map((r) => `${r.authorId}:${r.targetId}`));
    const reminded = new Set(
      alreadyReminded.map((o) => `${o.requesterId}:${o.commerceId}`)
    );

    // Un comprador con varios pedidos cerrados en la misma tienda recibe un solo aviso.
    const groups = new Map<string, string[]>();
    for (const o of orders) {
      const key = `${o.requesterId}:${o.commerceId}`;
      groups.set(key, [...(groups.get(key) ?? []), o.id]);
    }

    let sent = 0;
    for (const [key, ids] of groups) {
      const [requesterId, commerceId] = key.split(':');
      const commerce = commerceById.get(commerceId);
      // Se marcan siempre (también los que no se avisan) para no reconsiderarlos.
      const claimed = await this.prisma.catalogOrder.updateMany({
        where: { id: { in: ids }, reviewReminderSentAt: null },
        data: { reviewReminderSentAt: now },
      });
      if (claimed.count === 0) continue; // otra ejecución ya los tomó
      if (
        !commerce ||
        commerce.userId === requesterId ||
        reviewed.has(`${requesterId}:${commerce.userId}`) ||
        reminded.has(key)
      ) {
        continue;
      }
      await this.notifications
        .createForUser(requesterId, {
          type: NotificationType.REVIEW,
          icon: 'StarIcon',
          color: 'yellow',
          title: '¿Qué tal tu pedido?',
          message: `Cuéntales a otros cómo te fue con ${commerce.name}: tu reseña ayuda a decidir.`,
          link: `/p/${commerce.user.username}?tab=reviews`,
          metadata: { commerceId, orderIds: ids },
        })
        .then(() => {
          sent++;
        })
        .catch((e) =>
          this.logger.warn(`Recordatorio de reseña falló: ${String(e)}`)
        );
    }
    return sent;
  }
}
