import {
  weeklyPicksFor,
  type WeeklyOffer,
} from '../../domains/commerce-core/catalog/weekly-picks.util';
import { WeeklyDigestScheduler } from '../../domains/commerce-core/catalog/weekly-digest.scheduler';
import { NotificationsService } from '../../domains/engagement/notifications/notifications.service';

const offer = (over: Partial<WeeklyOffer> = {}): WeeklyOffer => ({
  id: 'p1',
  name: 'Café',
  commerceName: 'Bodega Ana',
  ownerId: 'owner-1',
  currency: 'USD',
  price: 8,
  compareAtPrice: 10,
  ...over,
});

describe('weeklyPicksFor', () => {
  it('solo ofertas de sus favoritos o de tiendas que sigue', () => {
    const offers = [
      offer({ id: 'a' }),
      offer({ id: 'b', ownerId: 'owner-2' }),
      offer({ id: 'c', ownerId: 'owner-3' }),
    ];
    const { picks, total } = weeklyPicksFor(
      offers,
      new Set(['b']),
      new Set(['owner-1'])
    );
    expect(total).toBe(2);
    expect(picks.map((p) => p.favorite)).toEqual([true, false]);
  });

  it('favoritos primero y luego mayor descuento; descuentos menores a 10 % no cuentan', () => {
    const offers = [
      offer({ id: 'a', name: 'A', price: 7, compareAtPrice: 10 }), // 30 %
      offer({ id: 'b', name: 'B', price: 9, compareAtPrice: 10 }), // 10 %
      offer({ id: 'c', name: 'C', price: 9.5, compareAtPrice: 10 }), // 5 %
      offer({ id: 'd', name: 'D', price: 10, compareAtPrice: 10 }), // sin oferta
    ];
    const { picks } = weeklyPicksFor(
      offers,
      new Set(['b']),
      new Set(['owner-1'])
    );
    expect(picks.map((p) => [p.name, p.percent, p.favorite])).toEqual([
      ['B', 10, true],
      ['A', 30, false],
    ]);
  });

  it('máximo 5 líneas pero cuenta el total; bolívares con Bs', () => {
    const offers = Array.from({ length: 8 }, (_, i) =>
      offer({ id: `p${i}`, currency: 'VES' })
    );
    const { picks, total } = weeklyPicksFor(
      offers,
      new Set(),
      new Set(['owner-1'])
    );
    expect(picks).toHaveLength(5);
    expect(total).toBe(8);
    expect(picks[0].priceLabel).toBe('Bs 8.00');
  });

  it('sin favoritos ni tiendas seguidas no hay nada', () => {
    expect(weeklyPicksFor([offer()], new Set(), new Set())).toEqual({
      picks: [],
      total: 0,
    });
  });
});

describe('WeeklyDigestScheduler', () => {
  const prisma: any = {
    product: { findMany: jest.fn() },
    productFavorite: { findMany: jest.fn() },
    follow: { findMany: jest.fn() },
    user: { findMany: jest.fn() },
    notification: { findMany: jest.fn() },
  };
  const notifications = { notifyWeeklyDigest: jest.fn().mockResolvedValue({}) };
  const scheduler = new WeeklyDigestScheduler(prisma, notifications as any);
  const product = {
    id: 'p1',
    name: 'Café',
    price: 8,
    compareAtPrice: 10,
    commerce: {
      name: 'Bodega Ana',
      userId: 'owner-1',
      settings: { currency: 'USD' },
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.product.findMany.mockResolvedValue([product]);
    prisma.productFavorite.findMany.mockResolvedValue([
      { userId: 'u1', productId: 'p1' },
    ]);
    prisma.follow.findMany.mockResolvedValue([
      { followerId: 'u2', followingId: 'owner-1' },
    ]);
    prisma.user.findMany.mockResolvedValue([{ id: 'u1' }, { id: 'u2' }]);
    prisma.notification.findMany.mockResolvedValue([]);
  });

  it('manda un resumen por persona con lo suyo', async () => {
    expect(await scheduler.send(new Date('2026-12-26T14:00:00Z'))).toBe(2);
    expect(notifications.notifyWeeklyDigest).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ total: 1 })
    );
    const where = prisma.product.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({
      forSale: true,
      commerce: { isPublic: true, user: { isActive: true } },
    });
  });

  it('no repite a quien ya lo recibió esta semana', async () => {
    prisma.notification.findMany.mockResolvedValue([{ userId: 'u1' }]);
    expect(await scheduler.send()).toBe(1);
    expect(notifications.notifyWeeklyDigest).not.toHaveBeenCalledWith(
      'u1',
      expect.anything()
    );
    expect(prisma.notification.findMany.mock.calls[0][0].where.title).toBe(
      NotificationsService.WEEKLY_DIGEST_TITLE
    );
  });

  it('sin ofertas o sin interesados no consulta más ni avisa', async () => {
    prisma.product.findMany.mockResolvedValue([]);
    expect(await scheduler.send()).toBe(0);
    expect(prisma.productFavorite.findMany).not.toHaveBeenCalled();

    prisma.product.findMany.mockResolvedValue([product]);
    prisma.productFavorite.findMany.mockResolvedValue([]);
    prisma.follow.findMany.mockResolvedValue([]);
    expect(await scheduler.send()).toBe(0);
    expect(notifications.notifyWeeklyDigest).not.toHaveBeenCalled();
  });

  it('un fallo al avisar a una persona no frena a las demás', async () => {
    notifications.notifyWeeklyDigest.mockRejectedValueOnce(new Error('down'));
    expect(await scheduler.send()).toBe(2);
  });
});

describe('notifyWeeklyDigest', () => {
  it('arma un solo aviso con las líneas y cuántas más hay', async () => {
    const createForUser = jest.fn().mockResolvedValue({});
    const svc: any = { createForUser };
    await NotificationsService.prototype.notifyWeeklyDigest.call(svc, 'u1', {
      picks: [
        {
          name: 'Café',
          commerceName: 'Bodega Ana',
          priceLabel: '$8.00',
          percent: 20,
          favorite: true,
        },
      ],
      total: 4,
    });
    const [userId, dto, opts] = createForUser.mock.calls[0];
    expect(userId).toBe('u1');
    expect(dto.title).toBe(NotificationsService.WEEKLY_DIGEST_TITLE);
    expect(dto.message).toContain('💚 Café (Bodega Ana): $8.00, -20%');
    expect(dto.message).toContain('…y 3 más.');
    expect(opts).toEqual({ push: false, telegram: true });
  });
});
