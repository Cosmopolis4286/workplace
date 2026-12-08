import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationsService } from '../../engagement/notifications/notifications.service';
import { ExpenseRecurrence, ExpenseStatus } from '@prisma/client';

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
      const generated = await this.generateRecurring();
      this.logger.log(`${generated.count} recurring expense(s) generated`);
      const result = await this.markOverdue();
      this.logger.log(
        `Daily expense overdue check completed: ${result.count} expense(s) marked OVERDUE`
      );
    } catch (error) {
      this.logger.error('Daily expense overdue check failed:', error);
    }
  }

  // Siguiente fecha de un gasto recurrente.
  static nextDate(date: Date, recurrence: ExpenseRecurrence): Date {
    const next = new Date(date);
    if (recurrence === ExpenseRecurrence.WEEKLY) {
      next.setUTCDate(next.getUTCDate() + 7);
    } else {
      // Mensual: conserva el día, o el último del mes si no existe (31 → 28).
      const day = next.getUTCDate();
      next.setUTCDate(1);
      next.setUTCMonth(next.getUTCMonth() + 1);
      const last = new Date(
        Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)
      ).getUTCDate();
      next.setUTCDate(Math.min(day, last));
    }
    return next;
  }

  // Crea la siguiente ocurrencia de cada gasto recurrente cuya fecha ya llegó.
  // updateMany sobre recurrenceGenerated=false hace de cerrojo: dos ejecuciones
  // (o dos instancias) no duplican el gasto. Si faltan varias ocurrencias
  // (servidor caído), una por corrida diaria las va alcanzando.
  async generateRecurring(now = new Date()) {
    const sources = await this.prisma.expense.findMany({
      where: {
        recurrence: { not: ExpenseRecurrence.NONE },
        recurrenceGenerated: false,
        status: { not: ExpenseStatus.CANCELLED },
        date: { lte: now },
      },
      take: 500,
    });
    let created = 0;
    for (const src of sources) {
      const claimed = await this.prisma.expense.updateMany({
        where: { id: src.id, recurrenceGenerated: false },
        data: { recurrenceGenerated: true },
      });
      if (claimed.count === 0) continue;
      await this.prisma.expense.create({
        data: {
          description: src.description,
          amount: src.amount,
          date: ExpenseOverdueScheduler.nextDate(src.date, src.recurrence),
          type: src.type,
          status: ExpenseStatus.PENDING,
          paymentMethod: src.paymentMethod,
          supplier: src.supplier,
          notes: src.notes,
          categoryId: src.categoryId,
          commerceId: src.commerceId,
          recurrence: src.recurrence,
        },
      });
      created++;
    }
    return { count: created };
  }

  async markOverdue(now = new Date()) {
    // Vence al día siguiente de su fecha: un gasto que vence hoy sigue
    // pendiente hasta que termine el día.
    const startOfToday = new Date(now);
    startOfToday.setUTCHours(0, 0, 0, 0);
    const due = await this.prisma.expense.findMany({
      where: { status: ExpenseStatus.PENDING, date: { lt: startOfToday } },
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
