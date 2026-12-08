import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import { PrismaService } from '../../../prisma/prisma.service';
import { CommerceResolverService } from '../../../common/commerce-resolver/commerce-resolver.service';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { UpdateExpenseDto } from './dto/update-expense.dto';
import { QueryExpensesDto } from './dto/query-expenses.dto';
import { CreateExpenseCategoryDto } from './dto/create-expense-category.dto';
import { UpdateExpenseCategoryDto } from './dto/update-expense-category.dto';
import { ExpenseStatus, Prisma } from '@prisma/client';
import { deleteReceiptFile } from './expense-receipts.util';
import {
  div,
  isPositive,
  mul,
  percentChange,
  toDecimal,
  toNumber,
} from '../../../common/money/money';

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commerceResolver: CommerceResolverService,
    private readonly i18n: I18nService
  ) {}

  // ── Helpers ────────────────────────────────────────────────────────────────

  async getCommerceId(userId: string): Promise<string> {
    return this.commerceResolver.resolve(userId);
  }

  // ── Stats ──────────────────────────────────────────────────────────────────

  async getStats(commerceId: string) {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const startOfPrevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const startOfTrend = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const inMonth = { gte: startOfMonth, lt: startOfNextMonth };
    // Un gasto cancelado no cuenta en ningún total.
    const live = { not: ExpenseStatus.CANCELLED };
    const soon = new Date(now.getTime() + 7 * 86_400_000);

    const [
      currentMonth,
      prevMonth,
      byStatus,
      paidMonth,
      categories,
      spentByCategory,
      overdue,
      dueSoon,
      trendRows,
    ] = await Promise.all([
      this.prisma.expense.aggregate({
        where: { commerceId, status: live, date: inMonth },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.expense.aggregate({
        where: {
          commerceId,
          status: live,
          date: { gte: startOfPrevMonth, lt: startOfMonth },
        },
        _sum: { amount: true },
      }),
      this.prisma.expense.groupBy({
        by: ['status'],
        where: { commerceId, status: { in: ['PENDING', 'OVERDUE'] } },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.expense.aggregate({
        where: { commerceId, status: ExpenseStatus.PAID, date: inMonth },
        _sum: { amount: true },
      }),
      this.prisma.expenseCategory.findMany({
        where: { commerceId },
        select: { id: true, name: true, color: true, budget: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.expense.groupBy({
        by: ['categoryId'],
        where: { commerceId, status: live, date: inMonth },
        _sum: { amount: true },
      }),
      this.prisma.expense.findMany({
        where: { commerceId, status: ExpenseStatus.OVERDUE },
        select: { id: true, description: true, amount: true, date: true },
        orderBy: { date: 'asc' },
        take: 5,
      }),
      this.prisma.expense.findMany({
        where: {
          commerceId,
          status: ExpenseStatus.PENDING,
          date: { gte: now, lte: soon },
        },
        select: { id: true, description: true, amount: true, date: true },
        orderBy: { date: 'asc' },
        take: 5,
      }),
      this.prisma.$queryRaw<Array<{ month: Date; total: Prisma.Decimal }>>(
        Prisma.sql`SELECT date_trunc('month', "date") AS month, SUM("amount") AS total
          FROM "expenses"
          WHERE "commerceId" = ${commerceId}
            AND "status" <> 'CANCELLED'
            AND "date" >= ${startOfTrend}
            AND "date" < ${startOfNextMonth}
          GROUP BY 1 ORDER BY 1`
      ),
    ]);

    const statusMap = Object.fromEntries(
      byStatus.map((s) => [
        s.status,
        { amount: toNumber(s._sum.amount ?? 0), count: s._count },
      ])
    );

    const totalMonthly = toDecimal(currentMonth._sum.amount ?? 0);
    const totalPrev = toDecimal(prevMonth._sum.amount ?? 0);
    const changeVsPrev = percentChange(totalPrev, totalMonthly) ?? 0;

    // Gasto del mes por categoría frente a su presupuesto. El % de presupuesto
    // usado solo cuenta categorías con presupuesto (antes el gasto sin
    // categoría inflaba el porcentaje).
    const spentMap = new Map(
      spentByCategory.map((r) => [r.categoryId, toDecimal(r._sum.amount ?? 0)])
    );
    const byCategory = categories
      .map((c) => {
        const budget = toDecimal(c.budget);
        const spent = spentMap.get(c.id) ?? toDecimal(0);
        return {
          categoryId: c.id as string | null,
          name: c.name,
          color: c.color,
          budget: toNumber(budget),
          spent: toNumber(spent),
          percent: isPositive(budget)
            ? toNumber(mul(div(spent, budget), 100), 1)
            : null,
        };
      })
      .filter((c) => c.budget > 0 || c.spent > 0);
    const uncategorized = spentMap.get(null);
    if (uncategorized && isPositive(uncategorized)) {
      byCategory.push({
        categoryId: null,
        name: 'Sin categoría',
        color: '#6b7280',
        budget: 0,
        spent: toNumber(uncategorized),
        percent: null,
      });
    }
    const budgetTotal = categories.reduce(
      (sum, c) => sum.plus(toDecimal(c.budget)),
      toDecimal(0)
    );
    const spentInBudgeted = byCategory
      .filter((c) => c.budget > 0)
      .reduce((sum, c) => sum.plus(toDecimal(c.spent)), toDecimal(0));
    const budgetUsed = isPositive(budgetTotal)
      ? toNumber(mul(div(spentInBudgeted, budgetTotal), 100), 1)
      : 0;

    return {
      totalMonthly: toNumber(totalMonthly),
      totalPrevMonth: toNumber(totalPrev),
      changeVsPrev,
      pendingAmount: statusMap['PENDING']?.amount ?? 0,
      pendingCount: statusMap['PENDING']?.count ?? 0,
      paidAmount: toNumber(paidMonth._sum.amount ?? 0),
      overdueAmount: statusMap['OVERDUE']?.amount ?? 0,
      overdueCount: statusMap['OVERDUE']?.count ?? 0,
      totalCount: currentMonth._count,
      budgetTotal: toNumber(budgetTotal),
      budgetUsed,
      dailyAverage: toNumber(div(totalMonthly, now.getDate())),
      byCategory,
      overdue: overdue.map((e) => ({ ...e, amount: toNumber(e.amount) })),
      dueSoon: dueSoon.map((e) => ({ ...e, amount: toNumber(e.amount) })),
      trend: trendRows.map((r) => ({
        month: r.month.toISOString().slice(0, 7),
        total: toNumber(r.total),
      })),
    };
  }

  // Igual que getStats() pero agregado sobre TODOS los comercios, sin
  // commerceId — para BusinessReportsService.getPlatformSummary() (SUPERADMIN/
  // ADMIN, ver ese servicio para el porqué de esta versión separada).
  async getPlatformStats() {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfPrevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const endOfPrevMonth = new Date(
      now.getFullYear(),
      now.getMonth(),
      0,
      23,
      59,
      59
    );

    const [currentMonth, prevMonth, byStatus] = await Promise.all([
      this.prisma.expense.aggregate({
        where: {
          status: { not: ExpenseStatus.CANCELLED },
          date: { gte: startOfMonth },
        },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.expense.aggregate({
        where: {
          status: { not: ExpenseStatus.CANCELLED },
          date: { gte: startOfPrevMonth, lte: endOfPrevMonth },
        },
        _sum: { amount: true },
      }),
      this.prisma.expense.groupBy({
        by: ['status'],
        _sum: { amount: true },
        _count: true,
      }),
    ]);

    const statusMap = Object.fromEntries(
      byStatus.map((s) => [
        s.status,
        { amount: toNumber(s._sum.amount ?? 0), count: s._count },
      ])
    );

    const totalMonthly = toDecimal(currentMonth._sum.amount ?? 0);
    const totalPrev = toDecimal(prevMonth._sum.amount ?? 0);
    const changeVsPrev = percentChange(totalPrev, totalMonthly) ?? 0;

    return {
      totalMonthly: toNumber(totalMonthly),
      totalPrevMonth: toNumber(totalPrev),
      changeVsPrev,
      pendingAmount: statusMap['PENDING']?.amount ?? 0,
      paidAmount: statusMap['PAID']?.amount ?? 0,
      overdueAmount: statusMap['OVERDUE']?.amount ?? 0,
      totalCount: currentMonth._count,
    };
  }

  // ── Expenses CRUD ──────────────────────────────────────────────────────────

  private buildWhere(
    commerceId: string,
    query: QueryExpensesDto
  ): Prisma.ExpenseWhereInput {
    const { status, type, categoryId, search, dateFrom, dateTo } = query;
    const where: Prisma.ExpenseWhereInput = { commerceId };
    if (status) where.status = status;
    if (type) where.type = type;
    if (categoryId) where.categoryId = categoryId;
    if (search) {
      where.OR = [
        { description: { contains: search, mode: 'insensitive' } },
        { supplier: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (dateFrom || dateTo) {
      const range: Prisma.DateTimeFilter = {};
      if (dateFrom) range.gte = new Date(dateFrom);
      if (dateTo) {
        range.lte = new Date(
          dateTo.length === 10 ? `${dateTo}T23:59:59.999` : dateTo
        );
      }
      where.date = range;
    }
    return where;
  }

  async findAll(commerceId: string, query: QueryExpensesDto) {
    const { page = 1, limit = 20 } = query;
    const where = this.buildWhere(commerceId, query);

    const [data, total, filteredSum] = await Promise.all([
      this.prisma.expense.findMany({
        where,
        include: {
          category: { select: { id: true, name: true, color: true } },
        },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.expense.count({ where }),
      // Total de lo filtrado (sin contar cancelados), no solo de la página.
      this.prisma.expense.aggregate({
        where: { ...where, status: query.status ?? { not: 'CANCELLED' } },
        _sum: { amount: true },
      }),
    ]);

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      filteredTotal: toNumber(filteredSum._sum.amount ?? 0),
    };
  }

  async exportCsv(commerceId: string, query: QueryExpensesDto) {
    const rows = await this.prisma.expense.findMany({
      where: this.buildWhere(commerceId, query),
      include: { category: { select: { name: true } } },
      orderBy: { date: 'desc' },
      take: 5000,
    });
    // Evita que Excel interprete texto del usuario como fórmula.
    // Separador ";" y coma decimal: así lo abre Excel en español (igual que
    // useDataExport en el frontend).
    const cell = (v: unknown) => {
      if (typeof v === 'number') return String(v).replace('.', ',');
      let t = v == null ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
      return `"${t.replace(/"/g, '""')}"`;
    };
    const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '');
    const header = [
      'Fecha',
      'Descripción',
      'Categoría',
      'Tipo',
      'Estado',
      'Método de pago',
      'Proveedor',
      'Monto',
      'Pagado el',
      'Notas',
    ];
    const lines = rows.map((e) =>
      [
        day(e.date),
        e.description,
        e.category?.name ?? '',
        e.type,
        e.status,
        e.paymentMethod,
        e.supplier ?? '',
        toNumber(e.amount),
        day(e.paidAt),
        e.notes ?? '',
      ]
        .map(cell)
        .join(';')
    );
    return [header.map(cell).join(';'), ...lines].join('\r\n');
  }

  async findOne(id: string, commerceId: string) {
    const expense = await this.prisma.expense.findFirst({
      where: { id, commerceId },
      include: { category: true },
    });
    if (!expense)
      throw new NotFoundException(this.i18n.t('expenses.not_found'));
    return expense;
  }

  async create(commerceId: string, dto: CreateExpenseDto) {
    if (dto.categoryId) {
      const cat = await this.prisma.expenseCategory.findFirst({
        where: { id: dto.categoryId, commerceId },
      });
      if (!cat)
        throw new NotFoundException(this.i18n.t('expenses.category.not_found'));
    }

    return this.prisma.expense.create({
      data: {
        ...dto,
        date: new Date(dto.date),
        paidAt: dto.status === ExpenseStatus.PAID ? new Date() : null,
        commerceId,
      },
      include: { category: { select: { id: true, name: true, color: true } } },
    });
  }

  async update(id: string, commerceId: string, dto: UpdateExpenseDto) {
    const current = await this.findOne(id, commerceId);

    if (dto.categoryId) {
      const cat = await this.prisma.expenseCategory.findFirst({
        where: { id: dto.categoryId, commerceId },
      });
      if (!cat)
        throw new NotFoundException(this.i18n.t('expenses.category.not_found'));
    }

    // La fecha de pago sigue al estado: se fija al pasar a PAGADO y se limpia
    // al salir de él.
    // Una foto subida no se reemplaza ni se borra por esta vía.
    const { receipt: typedReceipt, ...rest } = dto;
    const keepsPhoto =
      /^(private-expense-receipts\/|\/uploads\/expenses\/)/.test(
        current.receipt ?? ''
      );
    let paidAt: Date | null | undefined;
    if (dto.status && dto.status !== current.status) {
      paidAt = dto.status === ExpenseStatus.PAID ? new Date() : null;
    }

    return this.prisma.expense.update({
      where: { id },
      data: {
        ...rest,
        ...(keepsPhoto || typedReceipt === undefined
          ? {}
          : { receipt: typedReceipt }),
        date: dto.date ? new Date(dto.date) : undefined,
        paidAt,
      },
      include: { category: { select: { id: true, name: true, color: true } } },
    });
  }

  async updateStatus(id: string, commerceId: string, status: ExpenseStatus) {
    await this.findOne(id, commerceId);
    // Atómico: solo cambia si el estado realmente es otro (evita pisar paidAt
    // si llegan dos "marcar pagado" a la vez).
    await this.prisma.expense.updateMany({
      where: { id, commerceId, status: { not: status } },
      data: {
        status,
        paidAt: status === ExpenseStatus.PAID ? new Date() : null,
      },
    });
    return this.findOne(id, commerceId);
  }

  async remove(id: string, commerceId: string) {
    const expense = await this.findOne(id, commerceId);
    await this.prisma.expense.delete({ where: { id } });
    await deleteReceiptFile(expense.receipt);
    return { message: this.i18n.t('expenses.deleted') };
  }

  async updateReceipt(id: string, commerceId: string, receipt: string) {
    const previous = await this.findOne(id, commerceId);
    const updated = await this.prisma.expense.update({
      where: { id },
      data: { receipt },
      include: { category: { select: { id: true, name: true, color: true } } },
    });
    // La foto anterior ya no es alcanzable: se borra del disco.
    if (previous.receipt && previous.receipt !== receipt) {
      await deleteReceiptFile(previous.receipt);
    }
    return updated;
  }

  // ── Categories CRUD ────────────────────────────────────────────────────────

  async findAllCategories(commerceId: string) {
    return this.prisma.expenseCategory.findMany({
      where: { commerceId },
      include: {
        _count: { select: { expenses: true } },
      },
      orderBy: { name: 'asc' },
    });
  }

  async createCategory(commerceId: string, dto: CreateExpenseCategoryDto) {
    const existing = await this.prisma.expenseCategory.findFirst({
      where: { name: dto.name, commerceId },
    });
    if (existing)
      throw new ConflictException(this.i18n.t('expenses.category.name_taken'));

    return this.prisma.expenseCategory.create({
      data: { ...dto, commerceId },
    });
  }

  async updateCategory(
    id: string,
    commerceId: string,
    dto: UpdateExpenseCategoryDto
  ) {
    const cat = await this.prisma.expenseCategory.findFirst({
      where: { id, commerceId },
    });
    if (!cat)
      throw new NotFoundException(this.i18n.t('expenses.category.not_found'));

    if (dto.name && dto.name !== cat.name) {
      const existing = await this.prisma.expenseCategory.findFirst({
        where: { name: dto.name, commerceId },
      });
      if (existing)
        throw new ConflictException(
          this.i18n.t('expenses.category.name_taken')
        );
    }

    return this.prisma.expenseCategory.update({ where: { id }, data: dto });
  }

  async removeCategory(id: string, commerceId: string) {
    const cat = await this.prisma.expenseCategory.findFirst({
      where: { id, commerceId },
      include: { _count: { select: { expenses: true } } },
    });
    if (!cat)
      throw new NotFoundException(this.i18n.t('expenses.category.not_found'));
    if (cat._count.expenses > 0) {
      throw new ConflictException(
        this.i18n.t('expenses.category.in_use', {
          args: { count: cat._count.expenses },
        })
      );
    }
    await this.prisma.expenseCategory.delete({ where: { id } });
    return { message: this.i18n.t('expenses.category.deleted') };
  }
}
