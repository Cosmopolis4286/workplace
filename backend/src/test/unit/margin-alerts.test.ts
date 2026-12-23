import { Prisma } from '@prisma/client';
import { evaluateMargin } from '../../domains/operations/pricing/margin-alert.util';
import { PriceGuardService } from '../../domains/operations/pricing/price-guard.service';
import {
  MARGIN_ALERT_TITLE,
  MarginAlertScheduler,
} from '../../domains/operations/pricing/margin-alert.scheduler';

describe('evaluateMargin', () => {
  it('precio por debajo de costo/(1−margen) está en riesgo', () => {
    // costo 13, margen mínimo 20 % → mínimo 16,25
    const e = evaluateMargin({ price: 15, costUsd: 13, minMarginPct: 20 });
    expect(e.minPrice).toBe(16.25);
    expect(e.belowMin).toBe(true);
    expect(e.gapUsd).toBe(1.25);
    expect(e.marginPct).toBe(13.3);
  });

  it('en el mínimo o por encima no alerta', () => {
    expect(
      evaluateMargin({ price: 16.25, costUsd: 13, minMarginPct: 20 }).belowMin
    ).toBe(false);
    expect(
      evaluateMargin({ price: 30, costUsd: 13, minMarginPct: 20 }).gapUsd
    ).toBe(0);
  });

  it('sin costo o con margen imposible (≥100 %) no alerta', () => {
    expect(
      evaluateMargin({ price: 5, costUsd: 0, minMarginPct: 20 }).belowMin
    ).toBe(false);
    expect(
      evaluateMargin({ price: 5, costUsd: 3, minMarginPct: 100 }).belowMin
    ).toBe(false);
  });
});

describe('PriceGuardService.getMarginAlerts', () => {
  const prisma: any = {
    product: { findMany: jest.fn() },
    purchase: { findMany: jest.fn() },
    commerceSettings: { findUnique: jest.fn() },
  };
  const service = new PriceGuardService(prisma, {} as any, {} as any);
  const D = (n: string) => new Prisma.Decimal(n);
  const prod = (
    id: string,
    price: string,
    cost: string,
    min: string | null = null
  ) => ({
    id,
    name: `P-${id}`,
    price: D(price),
    cost: D(cost),
    minMarginPct: min === null ? null : D(min),
  });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.commerceSettings.findUnique.mockResolvedValue({
      minMarginPct: D('20'),
    });
  });

  it('usa el promedio de las 5 compras más recientes y ordena por desfase', async () => {
    prisma.product.findMany.mockResolvedValue([
      prod('a', '15', '1'), // compras → costo 13 → mínimo 16,25: falta 1,25
      prod('b', '10', '9'), // sin compras: costo histórico 9 → mínimo 11,25: falta 1,25
      prod('c', '50', '10'), // bien
    ]);
    prisma.purchase.findMany.mockResolvedValue([
      // más reciente primero; la 6.ª compra (muy barata) no debe contar
      ...['14', '14', '12', '12', '13'].map((c) => ({
        productId: 'a',
        unitCostUsd: D(c),
      })),
      { productId: 'a', unitCostUsd: D('1') },
      { productId: 'c', unitCostUsd: D('10') },
    ]);
    const { data } = await service.getMarginAlerts('c1');
    expect(data.map((r) => r.productId)).toEqual(['a', 'b']);
    expect(data[0]).toMatchObject({
      costUsd: 13,
      minPrice: 16.25,
      gapUsd: 1.25,
      usingReplacementCost: true,
    });
    expect(data[1]).toMatchObject({ costUsd: 9, usingReplacementCost: false });
  });

  it('respeta el margen propio del producto sobre el del comercio', async () => {
    prisma.product.findMany.mockResolvedValue([prod('a', '12', '10', '5')]); // 5 % → mínimo 10,53
    prisma.purchase.findMany.mockResolvedValue([]);
    expect((await service.getMarginAlerts('c1')).data).toEqual([]);
  });

  it('sin productos no consulta compras', async () => {
    prisma.product.findMany.mockResolvedValue([]);
    expect(await service.getMarginAlerts('c1')).toEqual({ data: [] });
    expect(prisma.purchase.findMany).not.toHaveBeenCalled();
  });
});

describe('MarginAlertScheduler', () => {
  const prisma: any = {
    purchase: { findMany: jest.fn() },
    commerce: { findMany: jest.fn() },
    notification: { findMany: jest.fn() },
  };
  const priceGuard: any = { getMarginAlerts: jest.fn() };
  const notifications: any = { createForUser: jest.fn() };
  const scheduler = new MarginAlertScheduler(prisma, priceGuard, notifications);
  const row = (real: boolean) => ({
    productId: 'p',
    name: 'Harina',
    usingReplacementCost: real,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    notifications.createForUser.mockResolvedValue({});
    prisma.purchase.findMany.mockResolvedValue([
      { commerceId: 'c1' },
      { commerceId: 'c2' },
    ]);
    prisma.commerce.findMany.mockResolvedValue([
      { id: 'c1', userId: 'u1' },
      { id: 'c2', userId: 'u2' },
    ]);
    prisma.notification.findMany.mockResolvedValue([]);
  });

  it('avisa solo a quien tiene productos atrasados según compras reales', async () => {
    priceGuard.getMarginAlerts.mockImplementation(async (id: string) => ({
      data: id === 'c1' ? [row(true)] : [row(false)], // c2: solo costo cargado a mano
    }));
    expect(await scheduler.sendAlerts()).toBe(1);
    expect(notifications.createForUser).toHaveBeenCalledTimes(1);
    expect(notifications.createForUser.mock.calls[0][0]).toBe('u1');
    expect(notifications.createForUser.mock.calls[0][1]).toMatchObject({
      title: MARGIN_ALERT_TITLE,
      link: '/purchases?tab=margins',
    });
  });

  it('no repite el aviso dentro de la semana', async () => {
    prisma.notification.findMany.mockResolvedValue([{ userId: 'u1' }]);
    priceGuard.getMarginAlerts.mockResolvedValue({ data: [row(true)] });
    expect(await scheduler.sendAlerts()).toBe(1); // solo u2
    expect(notifications.createForUser.mock.calls[0][0]).toBe('u2');
  });

  it('sin compras en ningún comercio no hace nada', async () => {
    prisma.purchase.findMany.mockResolvedValue([]);
    expect(await scheduler.sendAlerts()).toBe(0);
    expect(priceGuard.getMarginAlerts).not.toHaveBeenCalled();
  });
});
