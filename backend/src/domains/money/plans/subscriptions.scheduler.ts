import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class SubscriptionsScheduler {
  private readonly logger = new Logger(SubscriptionsScheduler.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Runs every day at 01:00 AM.
   * Marks ACTIVE/TRIAL subscriptions as EXPIRED when their endAt has passed.
   */
  @Cron(CronExpression.EVERY_DAY_AT_1AM)
  async expireSubscriptions() {
    const now = new Date();

    const expired = await this.prisma.subscription.updateMany({
      where: {
        status: { in: ['ACTIVE', 'TRIAL'] },
        endAt: { not: null, lt: now },
      },
      data: { status: 'EXPIRED' },
    });

    if (expired.count > 0) {
      this.logger.log(`Expiradas ${expired.count} suscripción(es)`);
    }

    await this.activateScheduled(now);
  }

  /**
   * Activa los cambios de plan programados cuyo plan anterior ya venció
   * (startAt <= ahora). Solo se activa si el usuario no tiene otro plan
   * vigente: si renovó o subió a otro plan mientras tanto, el programado
   * queda sin efecto.
   */
  async activateScheduled(now = new Date()) {
    const due = await this.prisma.subscription.findMany({
      where: { status: 'SCHEDULED', startAt: { lte: now } },
      select: { id: true, userId: true },
    });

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
    }

    if (due.length > 0) {
      this.logger.log(`Procesados ${due.length} cambio(s) de plan programados`);
    }
  }
}
