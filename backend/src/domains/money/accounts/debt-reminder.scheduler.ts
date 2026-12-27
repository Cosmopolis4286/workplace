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
import { ledgerPhone } from './ledger.util';

const DAY = 24 * 60 * 60 * 1000;
// Aviso amable cuando faltan hasta 2 días (o es hoy). Una sola vez por ventana.
const WINDOW_DAYS = 2;
const MAX_ROWS = 3000;

/**
 * Recordatorio al cliente de que un fiado vence pronto, para que llegue con el
 * pago en vez de enterarse cuando ya venció. Solo a cuentas con teléfono o
 * correo verificados que coinciden con los del cliente del comercio.
 */
@Injectable()
export class DebtReminderScheduler {
  private readonly logger = new Logger(DebtReminderScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService
  ) {}

  // 11:00 en Caracas.
  @Cron('0 15 * * *')
  async handle() {
    try {
      const n = await this.sendReminders();
      if (n > 0) this.logger.log(`Recordatorios de fiado por vencer: ${n}`);
    } catch (error) {
      this.logger.error('Debt reminders failed:', error);
    }
  }

  /** Devuelve a cuántas personas se avisó. */
  async sendReminders(now = new Date()): Promise<number> {
    const today = todayForDueDates(now);
    const rows = await this.prisma.accountReceivable.findMany({
      where: {
        status: { in: OPEN_ACCOUNT_STATUSES },
        dueDate: {
          gte: today,
          lt: new Date(today.getTime() + (WINDOW_DAYS + 1) * DAY),
        },
        customerId: { not: null },
      },
      select: {
        amount: true,
        paidAmount: true,
        amountUsd: true,
        commerce: { select: { name: true } },
        customer: { select: { phone: true, email: true } },
      },
      take: MAX_ROWS,
    });
    const keyed = rows
      .map((r) => ({
        ...r,
        phone: ledgerPhone(r.customer?.phone),
        email: r.customer?.email?.trim().toLowerCase() || null,
      }))
      .filter((r) => r.phone || r.email);
    if (keyed.length === 0) return 0;

    const phones = [...new Set(keyed.map((r) => r.phone).filter(Boolean))];
    const emails = [...new Set(keyed.map((r) => r.email).filter(Boolean))];
    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        OR: [
          ...(phones.length
            ? [
                {
                  phoneVerifiedAt: { not: null },
                  phone: { in: phones as string[] },
                },
              ]
            : []),
          ...(emails.length
            ? [{ emailVerified: true, email: { in: emails as string[] } }]
            : []),
        ],
      },
      select: { id: true, phone: true, phoneVerifiedAt: true, email: true },
      take: MAX_ROWS,
    });
    if (users.length === 0) return 0;

    const byUser = new Map<
      string,
      { totalUsd: number; stores: Set<string>; count: number }
    >();
    for (const u of users) {
      const mine = keyed.filter(
        (r) =>
          (r.phone && u.phoneVerifiedAt && u.phone === r.phone) ||
          (r.email && u.email.toLowerCase() === r.email)
      );
      if (!mine.length) continue;
      const entry = { totalUsd: 0, stores: new Set<string>(), count: 0 };
      for (const r of mine) {
        const usd = toNumber(receivableBalanceUsd(r));
        if (usd <= 0) continue;
        entry.totalUsd += usd;
        entry.stores.add(r.commerce.name);
        entry.count++;
      }
      if (entry.count) byUser.set(u.id, entry);
    }
    if (byUser.size === 0) return 0;

    const recent = await this.prisma.notification.findMany({
      where: {
        userId: { in: [...byUser.keys()] },
        title: NotificationsService.DEBT_DUE_TITLE,
        createdAt: { gte: new Date(now.getTime() - (WINDOW_DAYS + 1) * DAY) },
      },
      select: { userId: true },
    });
    const already = new Set(recent.map((r) => r.userId));

    let sent = 0;
    for (const [userId, e] of byUser) {
      if (already.has(userId)) continue;
      await this.notifications
        .notifyDebtDueSoon(userId, {
          count: e.count,
          totalUsd: e.totalUsd,
          stores: [...e.stores],
        })
        .catch(() => undefined);
      sent++;
    }
    return sent;
  }
}
