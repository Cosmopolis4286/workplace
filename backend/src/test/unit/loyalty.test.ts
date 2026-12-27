import {
  countStamps,
  nextRedemptionCycle,
  programFrom,
  progressFrom,
} from '../../domains/commerce-core/catalog/loyalty.util';
import { LoyaltyService } from '../../domains/commerce-core/catalog/loyalty.service';

describe('programFrom', () => {
  it('apagado o sin premio no hay programa', () => {
    expect(programFrom(null)).toBeNull();
    expect(
      programFrom({ loyaltyEnabled: false, loyaltyReward: 'Café' })
    ).toBeNull();
    expect(
      programFrom({ loyaltyEnabled: true, loyaltyReward: '   ' })
    ).toBeNull();
    expect(
      programFrom({ loyaltyEnabled: true, loyaltyReward: null })
    ).toBeNull();
  });
  it('acota los sellos a 3–30 y recorta el premio', () => {
    expect(
      programFrom({
        loyaltyEnabled: true,
        loyaltyStampsRequired: 1,
        loyaltyReward: ' Café ',
      })
    ).toEqual({ required: 3, reward: 'Café' });
    expect(
      programFrom({
        loyaltyEnabled: true,
        loyaltyStampsRequired: 99,
        loyaltyReward: 'Café',
      })
    ).toEqual({ required: 30, reward: 'Café' });
    expect(
      programFrom({ loyaltyEnabled: true, loyaltyReward: 'Café' })?.required
    ).toBe(10);
  });
});

describe('progressFrom', () => {
  it('cuenta los sellos sin pasar del requerido y dice si ya puede canjear', () => {
    expect(progressFrom(4, 10)).toEqual({
      stamps: 4,
      required: 10,
      remaining: 6,
      canRedeem: false,
    });
    expect(progressFrom(10, 10)).toEqual({
      stamps: 10,
      required: 10,
      remaining: 0,
      canRedeem: true,
    });
    expect(progressFrom(13, 10)).toEqual({
      stamps: 10,
      required: 10,
      remaining: 0,
      canRedeem: true,
    });
    expect(progressFrom(-2, 10).stamps).toBe(0);
  });
});

describe('countStamps / nextRedemptionCycle', () => {
  const db = (last: any, count = 0, lastCycle: any = null) =>
    ({
      loyaltyRedemption: {
        findFirst: jest
          .fn()
          .mockImplementation(({ orderBy }: any) =>
            Promise.resolve(orderBy.cycle ? lastCycle : last)
          ),
      },
      catalogOrder: { count: jest.fn().mockResolvedValue(count) },
    }) as any;

  it('sin canjes cuenta todos los pedidos completados de la persona en la tienda', async () => {
    const d = db(null, 4);
    expect(await countStamps(d, 'u1', 'c1')).toBe(4);
    expect(d.catalogOrder.count).toHaveBeenCalledWith({
      where: {
        requesterId: 'u1',
        commerceId: 'c1',
        status: 'CLOSED',
        loyaltyRedemption: null,
      },
    });
  });

  it('tras un canje solo cuenta lo completado después, sin el pedido del canje', async () => {
    const at = new Date('2026-12-01T00:00:00Z');
    const d = db({ createdAt: at }, 2);
    expect(await countStamps(d, 'u1', 'c1')).toBe(2);
    const where = d.catalogOrder.count.mock.calls[0][0].where;
    expect(where.loyaltyRedemption).toBeNull();
    expect(where.OR).toEqual([
      { statusUpdatedAt: { gt: at } },
      { statusUpdatedAt: null, createdAt: { gt: at } },
    ]);
    // un canje cuyo pedido se canceló no reinicia la cuenta
    expect(d.loyaltyRedemption.findFirst.mock.calls[0][0].where.order).toEqual({
      status: { not: 'CANCELLED' },
    });
  });

  it('el ciclo del próximo canje es el máximo + 1 (incluidos los anulados)', async () => {
    expect(await nextRedemptionCycle(db(null, 0, null), 'u1', 'c1')).toBe(1);
    expect(
      await nextRedemptionCycle(db(null, 0, { cycle: 3 }), 'u1', 'c1')
    ).toBe(4);
  });
});

describe('LoyaltyService', () => {
  const settings = {
    loyaltyEnabled: true,
    loyaltyStampsRequired: 5,
    loyaltyReward: 'Pan gratis',
  };
  const prisma: any = {
    commerceSettings: { findUnique: jest.fn() },
    catalogOrder: { groupBy: jest.fn(), count: jest.fn() },
    loyaltyRedemption: { findFirst: jest.fn().mockResolvedValue(null) },
    commerce: { findMany: jest.fn() },
  };
  const service = new LoyaltyService(prisma);
  beforeEach(() => jest.clearAllMocks());

  it('tienda sin programa: enabled=false', async () => {
    prisma.commerceSettings.findUnique.mockResolvedValue({
      loyaltyEnabled: false,
    });
    expect(await service.getStoreCard('u1', 'c1')).toEqual({ enabled: false });
  });

  it('tienda con programa: premio y avance de la persona', async () => {
    prisma.commerceSettings.findUnique.mockResolvedValue(settings);
    prisma.catalogOrder.count.mockResolvedValue(5);
    expect(await service.getStoreCard('u1', 'c1')).toEqual({
      enabled: true,
      commerceId: 'c1',
      reward: 'Pan gratis',
      stamps: 5,
      required: 5,
      remaining: 0,
      canRedeem: true,
    });
  });

  it('mis tarjetas: solo tiendas donde ya compró, públicas, con programa; la más avanzada primero', async () => {
    prisma.catalogOrder.groupBy.mockResolvedValue([
      { commerceId: 'c1' },
      { commerceId: 'c2' },
    ]);
    prisma.commerce.findMany.mockResolvedValue([
      { id: 'c1', name: 'Ana', slug: 'ana', settings },
      { id: 'c2', name: 'Luis', slug: 'luis', settings },
    ]);
    prisma.catalogOrder.count.mockResolvedValueOnce(1).mockResolvedValueOnce(4);
    const res = await service.getMyCards('u1');
    expect(res.data.map((c) => [c.commerceName, c.stamps])).toEqual([
      ['Luis', 4],
      ['Ana', 1],
    ]);
    const where = prisma.commerce.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({
      isPublic: true,
      user: { isActive: true },
      settings: { is: { loyaltyEnabled: true } },
    });
  });

  it('sin compras no consulta tiendas', async () => {
    prisma.catalogOrder.groupBy.mockResolvedValue([]);
    expect(await service.getMyCards('u1')).toEqual({ data: [] });
    expect(prisma.commerce.findMany).not.toHaveBeenCalled();
  });
});
