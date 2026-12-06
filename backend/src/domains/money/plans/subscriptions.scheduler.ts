import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationsService } from '../../engagement/notifications/notifications.service';

const DAY_MS = 24 * 60 * 60 * 1000;
// Aviso previo: planes de pago que vencen dentro de 3 días (ventana de un día
// para que el cron diario avise una sola vez).
const EXPIRY_WARNING_DAYS = 3;

@Injectable()
export class SubscriptionsScheduler {
  private readonly logger = new Logger(SubscriptionsScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService
  ) {}

  /**
   * Runs every day at 01:00 AM.
   * Marks ACTIVE/TRIAL subscriptions as EXPIRED when their endAt has passed,
   * activates scheduled plan changes and warns about upcoming expirations.
   */
  @Cron(CronExpression.EVERY_DAY_AT_1AM)
  async expireSubscriptions() {
    const now = new Date();

    const toExpire = await this.prisma.subscription.findMany({
      where: {
        status: { in: ['ACTIVE', 'TRIAL'] },
        endAt: { not: null, lt: now },
      },
      select: {
        id: true,
        userId: true,
        plan: { select: { name: true, price: true } },
      },
    });
    if (toExpire.length > 0) {
      await this.prisma.subscription.updateMany({
        where: { id: { in: toExpire.map((s) => s.id) } },
        data: { status: 'EXPIRED' },
      });
      this.logger.log(`Expiradas ${toExpire.length} suscripción(es)`);
    }

    const activated = await this.activateScheduled(now);
    const activatedUsers = new Set(activated.map((a) => a.userId));

    // Quien pasa al plan programado recibe ese aviso; al resto se le avisa
    // del vencimiento (solo planes de pago: perder uno gratis no cambia nada).
    for (const sub of toExpire) {
      if (activatedUsers.has(sub.userId) || Number(sub.plan.price) <= 0) {
        continue;
      }
      this.safeNotify(() =>
        this.notifications.notifyPlanExpired(sub.userId, sub.plan.name)
      );
    }
    for (const a of activated) {
      this.safeNotify(() =>
        this.notifications.notifyPlanChangeActivated(a.userId, a.planName)
      );
    }

    await this.warnExpiringSoon(now);
  }

  /** Avisa a quien tiene un plan de pago que vence en ~3 días. */
  async warnExpiringSoon(now = new Date()) {
    const upper = new Date(now.getTime() + EXPIRY_WARNING_DAYS * DAY_MS);
    const lower = new Date(upper.getTime() - DAY_MS);
    const expiring = await this.prisma.subscription.findMany({
      where: {
        status: 'ACTIVE',
        endAt: { gt: lower, lte: upper },
        plan: { price: { gt: 0 } },
      },
      select: {
        userId: true,
        endAt: true,
        plan: { select: { name: true } },
      },
    });
    for (const sub of expiring) {
      if (!sub.endAt) continue;
      const endAt = sub.endAt;
      this.safeNotify(() =>
        this.notifications.notifyPlanExpiringSoon(
          sub.userId,
          sub.plan.name,
          endAt
        )
      );
    }
    return expiring.length;
  }

  /**
   * Activa los cambios de plan programados cuyo plan anterior ya venció
   * (startAt <= ahora). Solo se activa si el usuario no tiene otro plan
   * vigente: si renovó o subió a otro plan mientras tanto, el programado
   * queda sin efecto. Devuelve los que quedaron activos.
   */
  async activateScheduled(now = new Date()) {
    const due = await this.prisma.subscription.findMany({
      where: { status: 'SCHEDULED', startAt: { lte: now } },
      select: { id: true, userId: true, plan: { select: { name: true } } },
    });

    const activated: { userId: string; planName: string }[] = [];
    for (const sub of due) {
      const stillCovered = await this.prisma.subscription.findFirst({
        where: {
          userId: sub.userId,
          status: { in: ['ACTIVE', 'TRIAL'] },
          OR: [{ endAt: null }, { endAt: { gt: now } }],
        },
        select: { id: true },
      });
      await this.prisma.subscription.update({
        where: { id: sub.id },
        data: { status: stillCovered ? 'CANCELLED' : 'ACTIVE' },
      });
      if (!stillCovered) {
        activated.push({ userId: sub.userId, planName: sub.plan.name });
      }
    }

    if (due.length > 0) {
      this.logger.log(`Procesados ${due.length} cambio(s) de plan programados`);
    }
    return activated;
  }

  private safeNotify(fn: () => Promise<unknown>) {
    Promise.resolve()
      .then(fn)
      .catch(() => undefined);
  }
}
