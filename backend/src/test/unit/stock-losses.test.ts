import { Prisma } from '@prisma/client';
import {
  expiryInfo,
  lossCostUsd,
  parseExpiry,
} from '../../domains/operations/stock-losses/expiry.util';
import { StockLossesService } from '../../domains/operations/stock-losses/stock-losses.service';
import { ExpiryScheduler } from '../../domains/operations/stock-losses/expiry.scheduler';

describe('expiry.util', () => {
  const at = (iso: string) => new Date(iso);

  it('un producto vende hasta su último día y vence al siguiente (hora de Caracas)', () => {
    const expires = parseExpiry('2026-12-25') as Date;
    // 25/12 23:30 en Caracas = 26/12 03:30 UTC: último día
    expect(expiryInfo(expires, at('2026-12-26T03:30:00Z'))).toEqual({
      daysLeft: 0,
      state: 'SOON',
    });
    // 26/12 00:10 en Caracas: ya venció
    expect(expiryInfo(expires, at('2026-12-26T04:10:00Z'))).toEqual({
      daysLeft: -1,
      state: 'EXPIRED',
    });
  });

  it('por vencer = 3 días o menos; más lejos no avisa', () => {
    const expires = parseExpiry('2026-12-30') as Date;
    expect(expiryInfo(expires, at('2026-12-27T16:00:00Z')).state).toBe('SOON');
    expect(expiryInfo(expires, at('2026-12-26T16:00:00Z')).state).toBe('OK');
  });

  it('parseExpiry: vacío no toca, null quita, fecha mala no pasa', () => {
    expect(parseExpiry(undefined)).toBeUndefined();
    expect(parseExpiry('')).toBeUndefined();
    expect(parseExpiry(null)).toBeNull();
    expect(parseExpiry('2026-13-45')).toBeUndefined();
  });

  it('costo de la merma al centavo', () => {
    expect(lossCostUsd(2.5, 3.333)).toBe(8.33);
    expect(lossCostUsd(0.1, 0.2)).toBe(0.02);
  });
});

describe('StockLossesService', () => {
  const D = (n: string) => new Prisma.Decimal(n);
  const tx: any = {
    $queryRaw: jest.fn(),
    product: { update: jest.fn(), findUnique: jest.fn() },
    stockLoss: { create: jest.fn() },
  };
  const prisma: any = {
    product: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
    },
    stockLoss: { findMany: jest.fn() },
    $transaction: jest.fn((fn: any) => fn(tx)),
  };
  const resolver: any = { resolve: jest.fn().mockResolvedValue('c1') };
  const service = new StockLossesService(prisma, resolver);
  const queso = {
    id: 'p1',
    name: 'Queso',
    unit: 'kg',
    cost: D('4.5'),
    isBundle: false,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    resolver.resolve.mockResolvedValue('c1');
    prisma.$transaction.mockImplementation((fn: any) => fn(tx));
    prisma.product.findFirst.mockResolvedValue(queso);
    tx.$queryRaw.mockResolvedValue([{ stock: 13, stockFraction: D('0.5') }]);
    tx.product.findUnique.mockResolvedValue({
      stock: 10,
      minStock: 5,
      status: 'AVAILABLE',
    });
    tx.stockLoss.create.mockImplementation(async ({ data }: any) => ({
      id: 'l1',
      ...data,
      quantity: D(String(data.quantity)),
      unitCostUsd: data.unitCostUsd,
      lostAt: new Date(),
    }));
  });

  it('baja el inventario sobre lo realmente disponible (13 − 0,5 = 12,5 → 10)', async () => {
    const r = await service.record('u1', {
      productId: 'p1',
      quantity: 2.5,
      reason: 'SPOILED',
    } as any);
    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { stock: 10, stockFraction: 0 },
    });
    expect(r.costUsd).toBe(11.25);
    expect(tx.stockLoss.create.mock.calls[0][0].data).toMatchObject({
      commerceId: 'c1',
      productName: 'Queso',
      unit: 'kg',
      createdBy: 'u1',
    });
  });

  it('no deja registrar más de lo que hay', async () => {
    await expect(
      service.record('u1', {
        productId: 'p1',
        quantity: 13,
        reason: 'EXPIRED',
      } as any)
    ).rejects.toThrow(/Solo hay 12.5 kg/);
    expect(tx.stockLoss.create).not.toHaveBeenCalled();
  });

  it('un producto por unidad no admite decimales', async () => {
    prisma.product.findFirst.mockResolvedValue({ ...queso, unit: 'unidad' });
    await expect(
      service.record('u1', {
        productId: 'p1',
        quantity: 1.5,
        reason: 'DAMAGED',
      } as any)
    ).rejects.toThrow(/por unidad entero/);
  });

  it('un pack no tiene stock propio', async () => {
    prisma.product.findFirst.mockResolvedValue({ ...queso, isBundle: true });
    await expect(
      service.record('u1', {
        productId: 'p1',
        quantity: 1,
        reason: 'DAMAGED',
      } as any)
    ).rejects.toThrow(/pack/);
  });

  it('un producto de otro comercio no existe', async () => {
    prisma.product.findFirst.mockResolvedValue(null);
    await expect(
      service.record('u1', {
        productId: 'x',
        quantity: 1,
        reason: 'OTHER',
      } as any)
    ).rejects.toThrow(/no encontrado/);
    expect(prisma.product.findFirst.mock.calls[0][0].where).toEqual({
      id: 'x',
      commerceId: 'c1',
    });
  });

  it('si se pierde todo el stock, el producto queda agotado y sin fecha de vencimiento', async () => {
    tx.$queryRaw.mockResolvedValue([{ stock: 4, stockFraction: D('0') }]);
    tx.product.findUnique.mockResolvedValue({
      stock: 0,
      minStock: 5,
      status: 'AVAILABLE',
    });
    await service.record('u1', {
      productId: 'p1',
      quantity: 4,
      reason: 'EXPIRED',
    } as any);
    const calls = tx.product.update.mock.calls.map((c: any) => c[0].data);
    expect(calls).toContainEqual({ status: 'OUT_OF_STOCK' });
    expect(calls).toContainEqual({ expiresAt: null });
  });

  it('resumen del mes por motivo, del más caro al más barato', async () => {
    const row = (reason: string, q: string, c: string) => ({
      id: reason + q,
      productId: 'p1',
      productName: 'Queso',
      unit: 'kg',
      quantity: D(q),
      unitCostUsd: D(c),
      reason,
      note: null,
      lostAt: new Date(),
    });
    prisma.stockLoss.findMany.mockResolvedValue([
      row('EXPIRED', '2', '5'),
      row('DAMAGED', '1', '3'),
      row('EXPIRED', '1', '5'),
    ]);
    const r = await service.list('u1', '2026-12');
    expect(r.totalCostUsd).toBe(18);
    expect(r.byReason).toEqual([
      { reason: 'EXPIRED', costUsd: 15, count: 2 },
      { reason: 'DAMAGED', costUsd: 3, count: 1 },
    ]);
    const where = prisma.stockLoss.findMany.mock.calls[0][0].where;
    expect(where.commerceId).toBe('c1');
    expect(where.lostAt.gte.toISOString()).toBe('2026-12-01T04:00:00.000Z');
  });

  it('por vencer: solo con stock, vencidos o a ≤3 días, con el costo en riesgo', async () => {
    const p = (id: string, expires: string, stock: number, frac = '0') => ({
      id,
      name: id,
      unit: 'kg',
      stock,
      stockFraction: D(frac),
      cost: D('2'),
      expiresAt: parseExpiry(expires) as Date,
    });
    prisma.product.findMany.mockResolvedValue([
      p('viejo', '2026-12-20', 3, '0.5'),
      p('pronto', '2026-12-25', 2),
      p('lejos', '2027-02-01', 9),
    ]);
    const r = await service.expiringFor('c1', new Date('2026-12-23T16:00:00Z'));
    expect(r.data.map((d) => [d.name, d.state, d.daysLeft])).toEqual([
      ['viejo', 'EXPIRED', -3],
      ['pronto', 'SOON', 2],
    ]);
    expect(r.data[0].quantity).toBe(2.5);
    expect(r.data[0].costAtRiskUsd).toBe(5);
  });

  it('poner o quitar la fecha de un producto propio', async () => {
    prisma.product.updateMany.mockResolvedValue({ count: 1 });
    await expect(service.setExpiry('u1', 'p1', '2026-12-30')).resolves.toEqual({
      expiresAt: '2026-12-30',
    });
    expect(prisma.product.updateMany.mock.calls[0][0].where).toEqual({
      id: 'p1',
      commerceId: 'c1',
    });
    await expect(service.setExpiry('u1', 'p1', null)).resolves.toEqual({
      expiresAt: null,
    });
    prisma.product.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.setExpiry('u1', 'otro', '2026-12-30')).rejects.toThrow(
      /no encontrado/
    );
    await expect(service.setExpiry('u1', 'p1', '2026-13-45')).rejects.toThrow(
      /inválida/
    );
  });
});

describe('ExpiryScheduler', () => {
  const prisma: any = {
    product: { findMany: jest.fn() },
    commerce: { findMany: jest.fn() },
    notification: { findMany: jest.fn() },
  };
  const losses: any = { expiringFor: jest.fn() };
  const notifications: any = { createForUser: jest.fn().mockResolvedValue({}) };
  const scheduler = new ExpiryScheduler(prisma, losses, notifications);

  beforeEach(() => {
    jest.clearAllMocks();
    notifications.createForUser.mockResolvedValue({});
    prisma.product.findMany.mockResolvedValue([
      { commerceId: 'c1' },
      { commerceId: 'c2' },
    ]);
    prisma.commerce.findMany.mockResolvedValue([
      { id: 'c1', userId: 'u1' },
      { id: 'c2', userId: 'u2' },
    ]);
    prisma.notification.findMany.mockResolvedValue([]);
  });

  it('avisa una vez al dueño con vencidos o por vencer y omite a quien no tiene', async () => {
    losses.expiringFor.mockImplementation(async (id: string) => ({
      data:
        id === 'c1'
          ? [
              { name: 'Queso', state: 'EXPIRED' },
              { name: 'Leche', state: 'SOON' },
            ]
          : [],
    }));
    await expect(scheduler.sendAlerts()).resolves.toBe(1);
    const [uid, payload] = notifications.createForUser.mock.calls[0];
    expect(uid).toBe('u1');
    expect(payload.message).toContain('1 ya venció');
    expect(payload.message).toContain('1 vence en 3 días o menos');
    expect(payload.message).toContain('Queso');
  });

  it('no repite el aviso si ya se mandó hoy', async () => {
    prisma.notification.findMany.mockResolvedValue([{ userId: 'u1' }]);
    losses.expiringFor.mockResolvedValue({
      data: [{ name: 'Queso', state: 'EXPIRED' }],
    });
    await expect(scheduler.sendAlerts()).resolves.toBe(1); // solo u2
    expect(
      notifications.createForUser.mock.calls.map((c: any) => c[0])
    ).toEqual(['u2']);
  });
});
