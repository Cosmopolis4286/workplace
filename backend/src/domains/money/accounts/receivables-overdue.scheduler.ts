import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationsService } from '../../engagement/notifications/notifications.service';
import { toNumber } from '../../../common/money/money';
import {
  OPEN_ACCOUNT_STATUSES,
  todayForDueDates,
} from './account-overdue.util';
import { receivableBalanceUsd } from './account-receivables.service';

const DAY = 24 * 60 * 60 * 1000;
// Se avisa una vez y no se insiste hasta pasados unos días: un aviso diario
// del mismo saldo se vuelve ruido y el comercio deja de leerlo.
const REPEAT_AFTER_DAYS = 3;
const MAX_ROWS = 5000;

/**
 * Avisa al dueño del comercio cuando tiene fiados vencidos. El cobro lo hace
 * él (recordatorio por su WhatsApp); la app solo le recuerda que hay a quién
 * cobrar.
 */
@Injectable()
export class ReceivablesOverdueScheduler {
  private readonly logger = new Logger(ReceivablesOverdueScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService
  ) {}

  // 10:20 en Caracas.
  @Cron('20 14 * * *')
  async handle() {
    try {
      const n = await this.sendReminders();
      if (n > 0) this.logger.log(`Avisos de fiado vencido: ${n}`);
    } catch (error) {
      this.logger.error('Receivables overdue reminders failed:', error);
    }
  }

  /** Devuelve a cuántos comercios se avisó. */
  async sendReminders(now = new Date()): Promise<number> {
    const rows = await this.prisma.accountReceivable.findMany({
      where: {
        status: { in: OPEN_ACCOUNT_STATUSES },
        dueDate: { lt: todayForDueDates(now) },
        customerId: { not: null },
      },
      select: {
        commerceId: true,
        customerId: true,
        amount: true,
        paidAmount: true,
        amountUsd: true,
      },
      take: MAX_ROWS,
    });
    if (rows.length === 0) return 0;

    const byCommerce = new Map<
      string,
      { customers: Set<string>; totalUsd: number }
    >();
    for (const r of rows) {
      const entry = byCommerce.get(r.commerceId) ?? {
        customers: new Set<string>(),
        totalUsd: 0,
      };
      entry.customers.add(r.customerId as string);
      entry.totalUsd += toNumber(receivableBalanceUsd(r));
      byCommerce.set(r.commerceId, entry);
    }

    const commerces = await this.prisma.commerce.findMany({
      where: { id: { in: [...byCommerce.keys()] }, user: { isActive: true } },
      select: { id: true, userId: true },
    });
    if (commerces.length === 0) return 0;

    const recent = await this.prisma.notification.findMany({
      where: {
        userId: { in: commerces.map((c) => c.userId) },
        title: NotificationsService.FIADO_OVERDUE_TITLE,
        createdAt: { gte: new Date(now.getTime() - REPEAT_AFTER_DAYS * DAY) },
      },
      select: { userId: true },
    });
    const alreadyAsked = new Set(recent.map((r) => r.userId));

    let sent = 0;
    for (const c of commerces) {
      if (alreadyAsked.has(c.userId)) continue;
      const entry = byCommerce.get(c.id);
      if (!entry || entry.totalUsd <= 0) continue;
      alreadyAsked.add(c.userId); // un dueño con varias tiendas recibe un solo aviso
      await this.notifications
        .notifyFiadoOverdue(c.userId, entry.customers.size, entry.totalUsd)
        .catch(() => undefined);
      sent++;
    }
    return sent;
  }
}
