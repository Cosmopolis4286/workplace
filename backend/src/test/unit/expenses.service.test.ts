import { Prisma } from '@prisma/client';
import { ExpensesService } from '../../domains/operations/expenses/expenses.service';
import { ExpenseOverdueScheduler } from '../../domains/operations/expenses/expense-overdue.scheduler';

const D = (v: string) => new Prisma.Decimal(v);

function makePrisma() {
  return {
    expense: {
      aggregate: jest.fn(),
      groupBy: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
    },
    expenseCategory: { findMany: jest.fn(), findFirst: jest.fn() },
    $queryRaw: jest.fn().mockResolvedValue([]),
  };
}

describe('ExpensesService.getStats', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let service: ExpensesService;
  beforeEach(() => {
    prisma = makePrisma();
    service = new ExpensesService(prisma as any, {} as any, {} as any);
  });

  it('totales, variación, presupuesto y gasto por categoría exactos con Decimal', async () => {
    prisma.expense.aggregate
      .mockResolvedValueOnce({ _sum: { amount: D('0.30') }, _count: 2 }) // mes
      .mockResolvedValueOnce({ _sum: { amount: D('0.20') } }) // mes previo
      .mockResolvedValueOnce({ _sum: { amount: D('0.20') } }); // pagado del mes
    prisma.expense.groupBy
      .mockResolvedValueOnce([
        { status: 'PENDING', _sum: { amount: D('0.10') }, _count: 1 },
      ])
      .mockResolvedValueOnce([
        { categoryId: 'cat1', _sum: { amount: D('0.30') } },
      ]);
    prisma.expenseCategory.findMany.mockResolvedValue([
      { id: 'cat1', name: 'Insumos', color: '#fff000', budget: D('1.20') },
    ]);
    prisma.$queryRaw.mockResolvedValue([
      { month: new Date('2026-12-01T00:00:00Z'), total: D('0.30') },
    ]);

    const stats = await service.getStats('c1');

    expect(stats.totalMonthly).toBe(0.3);
    expect(stats.changeVsPrev).toBe(50);
    expect(stats.pendingAmount).toBe(0.1);
    expect(stats.paidAmount).toBe(0.2);
    expect(stats.budgetTotal).toBe(1.2);
    expect(stats.budgetUsed).toBe(25);
    expect(stats.byCategory).toEqual([
      expect.objectContaining({ categoryId: 'cat1', spent: 0.3, percent: 25 }),
    ]);
    expect(stats.trend).toEqual([{ month: '2026-12', total: 0.3 }]);
  });

  it('el gasto sin categoría no infla el % de presupuesto y aparece aparte', async () => {
    prisma.expense.aggregate
      .mockResolvedValueOnce({ _sum: { amount: D('100') }, _count: 2 })
      .mockResolvedValueOnce({ _sum: { amount: null } })
      .mockResolvedValueOnce({ _sum: { amount: null } });
    prisma.expense.groupBy.mockResolvedValueOnce([]).mockResolvedValueOnce([
      { categoryId: 'cat1', _sum: { amount: D('10') } },
      { categoryId: null, _sum: { amount: D('90') } },
    ]);
    prisma.expenseCategory.findMany.mockResolvedValue([
      { id: 'cat1', name: 'A', color: '#000000', budget: D('100') },
    ]);

    const stats = await service.getStats('c1');

    expect(stats.changeVsPrev).toBe(0);
    expect(stats.budgetUsed).toBe(10);
    expect(stats.byCategory.at(-1)).toEqual(
      expect.objectContaining({ categoryId: null, spent: 90, budget: 0 })
    );
  });

  it('sin presupuesto el porcentaje usado es 0', async () => {
    prisma.expense.aggregate
      .mockResolvedValueOnce({ _sum: { amount: D('5') }, _count: 1 })
      .mockResolvedValueOnce({ _sum: { amount: null } })
      .mockResolvedValueOnce({ _sum: { amount: null } });
    prisma.expense.groupBy.mockResolvedValue([]);
    prisma.expenseCategory.findMany.mockResolvedValue([]);
    const stats = await service.getStats('c1');
    expect(stats.budgetUsed).toBe(0);
  });
});

describe('ExpensesService estado y pago', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let service: ExpensesService;
  beforeEach(() => {
    prisma = makePrisma();
    service = new ExpensesService(prisma as any, {} as any, {} as any);
    prisma.expense.findFirst.mockResolvedValue({
      id: 'e1',
      status: 'PENDING',
      receipt: null,
    });
  });

  it('marcar pagado fija paidAt de forma atómica', async () => {
    await service.updateStatus('e1', 'c1', 'PAID' as any);
    const arg = prisma.expense.updateMany.mock.calls[0][0];
    expect(arg.where).toEqual({
      id: 'e1',
      commerceId: 'c1',
      status: { not: 'PAID' },
    });
    expect(arg.data.paidAt).toBeInstanceOf(Date);
  });

  it('salir de PAGADO limpia paidAt', async () => {
    await service.updateStatus('e1', 'c1', 'PENDING' as any);
    expect(prisma.expense.updateMany.mock.calls[0][0].data.paidAt).toBeNull();
  });

  it('crear ya pagado registra paidAt', async () => {
    prisma.expense.create.mockResolvedValue({});
    await service.create('c1', {
      description: 'x',
      amount: 1,
      date: '2026-12-01',
      status: 'PAID',
    } as any);
    expect(prisma.expense.create.mock.calls[0][0].data.paidAt).toBeInstanceOf(
      Date
    );
  });

  it('editar a PAGADO desde PENDIENTE fija paidAt; sin cambio de estado no lo toca', async () => {
    prisma.expense.update.mockResolvedValue({});
    await service.update('e1', 'c1', { status: 'PAID' } as any);
    expect(prisma.expense.update.mock.calls[0][0].data.paidAt).toBeInstanceOf(
      Date
    );
    await service.update('e1', 'c1', { description: 'y' } as any);
    expect(prisma.expense.update.mock.calls[1][0].data.paidAt).toBeUndefined();
  });
});

describe('ExpensesService.exportCsv', () => {
  it('escapa comillas y neutraliza fórmulas', async () => {
    const prisma = makePrisma();
    prisma.expense.findMany.mockResolvedValue([
      {
        date: new Date('2026-12-01T00:00:00Z'),
        description: '=HYPERLINK("x")',
        category: { name: 'Ins"umos' },
        type: 'FIXED',
        status: 'PAID',
        paymentMethod: 'CASH',
        supplier: null,
        amount: D('10.50'),
        paidAt: null,
        notes: null,
      },
    ]);
    const service = new ExpensesService(prisma as any, {} as any, {} as any);
    const csv = await service.exportCsv('c1', {} as any);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('"Ins""umos"');
    expect(csv.split('\r\n')).toHaveLength(2);
  });
});

describe('ExpenseOverdueScheduler recurrencia', () => {
  it('nextDate mensual conserva el día o el último del mes', () => {
    const n = ExpenseOverdueScheduler.nextDate;
    expect(
      n(new Date('2026-01-31T00:00:00Z'), 'MONTHLY' as any)
        .toISOString()
        .slice(0, 10)
    ).toBe('2026-02-28');
    expect(
      n(new Date('2026-12-05T00:00:00Z'), 'MONTHLY' as any)
        .toISOString()
        .slice(0, 10)
    ).toBe('2027-01-05');
    expect(
      n(new Date('2026-12-05T00:00:00Z'), 'WEEKLY' as any)
        .toISOString()
        .slice(0, 10)
    ).toBe('2026-12-12');
  });

  it('genera la siguiente ocurrencia una sola vez (cerrojo por updateMany)', async () => {
    const prisma = makePrisma();
    const src = {
      id: 'e1',
      description: 'Alquiler',
      amount: D('100'),
      date: new Date('2026-12-03T00:00:00Z'),
      type: 'FIXED',
      paymentMethod: 'TRANSFER',
      supplier: null,
      notes: null,
      categoryId: 'cat1',
      commerceId: 'c1',
      recurrence: 'MONTHLY',
    };
    prisma.expense.findMany.mockResolvedValue([src, { ...src, id: 'e2' }]);
    prisma.expense.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 }); // otra instancia ya lo tomó
    const sched = new ExpenseOverdueScheduler(prisma as any, {} as any);

    const res = await sched.generateRecurring(new Date('2026-12-08T00:00:00Z'));

    expect(res.count).toBe(1);
    expect(prisma.expense.create).toHaveBeenCalledTimes(1);
    const data = prisma.expense.create.mock.calls[0][0].data;
    expect(data.status).toBe('PENDING');
    expect(data.date.toISOString().slice(0, 10)).toBe('2027-01-03');
    expect(data.recurrence).toBe('MONTHLY');
  });

  it('un gasto que vence hoy no se marca vencido hasta mañana', async () => {
    const prisma = makePrisma();
    const sched = new ExpenseOverdueScheduler(prisma as any, {} as any);
    await sched.markOverdue(new Date('2026-12-08T15:30:00Z'));
    expect(prisma.expense.findMany.mock.calls[0][0].where.date).toEqual({
      lt: new Date('2026-12-08T00:00:00Z'),
    });
  });
});
