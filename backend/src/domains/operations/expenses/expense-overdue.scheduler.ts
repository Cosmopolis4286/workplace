import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationsService } from '../../engagement/notifications/notifications.service';
import { ExpenseStatus } from '@prisma/client';

// Marca como OVERDUE los gastos PENDING cuya fecha ya pasó y avisa al dueño
// de cada negocio. Sin este cron, OVERDUE solo se aplicaba si alguien lo
// seteaba manualmente vía updateStatus.
@Injectable()
export class ExpenseOverdueScheduler {
  private readonly logger = new Logger(ExpenseOverdueScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async handleDailyOverdueCheck() {
    this.logger.log('Starting daily expense overdue check...');
    try {
      const result = await this.markOverdue();
      this.logger.log(
        `Daily expense overdue check completed: ${result.count} expense(s) marked OVERDUE`
      );
    } catch (error) {
      this.logger.error('Daily expense overdue check failed:', error);
    }
  }

  async markOverdue(now = new Date()) {
    const due = await this.prisma.expense.findMany({
      where: { status: ExpenseStatus.PENDING, date: { lt: now } },
      select: { id: true, commerceId: true },
    });
    if (due.length === 0) return { count: 0 };

    const result = await this.prisma.expense.updateMany({
      where: {
        id: { in: due.map((e) => e.id) },
        status: ExpenseStatus.PENDING,
      },
      data: { status: ExpenseStatus.OVERDUE },
    });

    // Un solo aviso por negocio con cuántos vencieron.
    const perCommerce = new Map<string, number>();
    for (const e of due) {
      perCommerce.set(e.commerceId, (perCommerce.get(e.commerceId) ?? 0) + 1);
    }
    for (const [commerceId, count] of perCommerce) {
      Promise.resolve()
        .then(() => this.notifications.notifyExpensesOverdue(commerceId, count))
        .catch(() => undefined);
    }
    return result;
  }
}
