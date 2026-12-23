import { Prisma } from '@prisma/client';
import {
  buildStatement,
  monthRange,
} from '../../domains/platform/reports/income-statement.util';
import { BusinessReportsService } from '../../domains/platform/reports/business-reports.service';

describe('monthRange', () => {
  it('mes de Caracas: de 04:00 UTC del día 1 a 04:00 UTC del siguiente', () => {
    const r = monthRange('2026-12');
    expect(r.from.toISOString()).toBe('2026-12-01T04:00:00.000Z');
    expect(r.to.toISOString()).toBe('2027-01-01T04:00:00.000Z');
  });

  it('rechaza meses mal escritos', () => {
    for (const bad of ['2026-13', '2026-00', '26-12', '2026/12', '']) {
      expect(() => monthRange(bad)).toThrow(/Mes inválido/);
    }
  });
});

describe('buildStatement', () => {
  const base = {
    orders: 100,
    counterSalesUsd: 50,
    counterSalesVes: 3650,
    vesPerUsd: 36.5,
    services: 25,
    purchases: 60,
    expensesByCategory: [
      { name: 'Alquiler', total: 40 },
      { name: 'Luz', total: 10.5 },
      { name: 'Vacía', total: 0 },
    ],
  };

  it('ingresos − compras − gastos, con los Bs a la tasa de hoy', () => {
    const s = buildStatement(base);
    expect(s.income.counterSalesVesInUsd).toBe(100);
    expect(s.income.total).toBe(275); // 100 + 50 + 100 + 25
    expect(s.expenses.total).toBe(50.5);
    expect(s.net).toBe(164.5); // 275 − 60 − 50,5
    expect(s.marginPct).toBe(59.8);
  });

  it('gastos por categoría de mayor a menor, sin categorías en cero', () => {
    expect(buildStatement(base).expenses.byCategory.map((c) => c.name)).toEqual(
      ['Alquiler', 'Luz']
    );
  });

  it('sin tasa los Bs no se inventan: quedan fuera del total y se avisa', () => {
    const s = buildStatement({ ...base, vesPerUsd: null });
    expect(s.income.vesConverted).toBe(false);
    expect(s.income.counterSalesVes).toBe(3650);
    expect(s.income.total).toBe(175);
  });

  it('sin ingresos no hay margen (no se divide por cero) y el neto es negativo', () => {
    const s = buildStatement({
      orders: 0,
      counterSalesUsd: 0,
      counterSalesVes: 0,
      vesPerUsd: 36.5,
      services: 0,
      purchases: 20,
      expensesByCategory: [{ name: 'Luz', total: 5 }],
    });
    expect(s.marginPct).toBeNull();
    expect(s.net).toBe(-25);
  });

  it('suma decimales sin error de punto flotante', () => {
    const s = buildStatement({
      ...base,
      orders: 0.1,
      counterSalesUsd: 0.2,
      counterSalesVes: 0,
      services: 0,
      purchases: 0,
      expensesByCategory: [],
    });
    expect(s.income.total).toBe(0.3);
  });
});

describe('BusinessReportsService.getIncomeStatement', () => {
  const D = (n: string) => new Prisma.Decimal(n);
  const prisma: any = {
    serviceRequest: { findMany: jest.fn() },
    order: { aggregate: jest.fn() },
    counterSale: { groupBy: jest.fn() },
    purchase: { findMany: jest.fn() },
    expense: { findMany: jest.fn() },
    exchangeRate: { findUnique: jest.fn() },
  };
  const capabilities: any = { has: jest.fn() };
  const resolver: any = { resolve: jest.fn().mockResolvedValue('c1') };
  const service = new BusinessReportsService(
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    resolver,
    capabilities,
    {} as any,
    prisma
  );

  beforeEach(() => {
    jest.clearAllMocks();
    resolver.resolve.mockResolvedValue('c1');
    prisma.serviceRequest.findMany.mockResolvedValue([]);
  });

  it('un independiente sin comercio ve solo sus servicios cerrados', async () => {
    capabilities.has.mockResolvedValue(false);
    prisma.serviceRequest.findMany.mockResolvedValue([
      { price: D('40') },
      { price: D('35.5') },
    ]);
    const r = await service.getIncomeStatement('u1', '2026-12');
    expect(r.isFreelancer).toBe(true);
    expect(r.income.services).toBe(75.5);
    expect(r.income.total).toBe(75.5);
    expect(prisma.order.aggregate).not.toHaveBeenCalled();
    const where = prisma.serviceRequest.findMany.mock.calls[0][0].where;
    expect(where.providerId).toBe('u1');
    expect(where.status).toBe('CLOSED');
  });

  it('un comercio junta pedidos, mostrador, compras y gastos del mes pedido', async () => {
    capabilities.has.mockResolvedValue(true);
    prisma.order.aggregate.mockResolvedValue({ _sum: { total: D('200') } });
    prisma.counterSale.groupBy.mockResolvedValue([
      { currency: 'USD', _sum: { total: D('30') } },
      { currency: 'VES', _sum: { total: D('730') } },
    ]);
    prisma.purchase.findMany.mockResolvedValue([
      { quantity: D('2.5'), unitCostUsd: D('10') },
      { quantity: D('4'), unitCostUsd: D('1.5') },
    ]);
    prisma.expense.findMany.mockResolvedValue([
      { amount: D('20'), category: { name: 'Alquiler' } },
      { amount: D('5'), category: null },
      { amount: D('7'), category: { name: 'Alquiler' } },
    ]);
    prisma.exchangeRate.findUnique.mockResolvedValue({
      rateToUsd: D('36.5'),
      isActive: true,
    });
    const r = await service.getIncomeStatement('u1', '2026-12');
    expect(r.isFreelancer).toBe(false);
    expect(r.income.total).toBe(250); // 200 + 30 + 730/36,5 (=20)
    expect(r.purchases).toBe(31); // 2,5×10 + 4×1,5
    expect(r.expenses.byCategory).toEqual([
      { name: 'Alquiler', total: 27 },
      { name: 'Sin categoría', total: 5 },
    ]);
    expect(r.net).toBe(250 - 31 - 32);
    const orderWhere = prisma.order.aggregate.mock.calls[0][0].where;
    expect(orderWhere.commerceId).toBe('c1');
    expect(orderWhere.status).toBe('DELIVERED');
    expect(orderWhere.completedAt.gte.toISOString()).toBe(
      '2026-12-01T04:00:00.000Z'
    );
    // los gastos cancelados no cuentan
    expect(prisma.expense.findMany.mock.calls[0][0].where.status).toEqual({
      not: 'CANCELLED',
    });
  });

  it('el cierre del día es solo para comercios y revisa la fecha', async () => {
    capabilities.has.mockResolvedValue(false);
    await expect(service.getDayClose('u1', '2026-12-23')).rejects.toThrow(
      /para comercios/
    );
    capabilities.has.mockResolvedValue(true);
    await expect(service.getDayClose('u1', 'ayer')).rejects.toThrow(
      /Fecha inválida/
    );
  });

  it('un mes mal escrito se rechaza antes de consultar nada', async () => {
    await expect(service.getIncomeStatement('u1', '2026-99')).rejects.toThrow(
      /Mes inválido/
    );
    expect(capabilities.has).not.toHaveBeenCalled();
  });
});
