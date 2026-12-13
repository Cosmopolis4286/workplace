import { OfferExpiryScheduler } from '../../domains/commerce-core/menu/offer-expiry.scheduler';

describe('OfferExpiryScheduler', () => {
  const prisma: any = {
    $queryRaw: jest.fn(),
    product: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    commerce: { findMany: jest.fn() },
  };
  const notifications: any = { createForUser: jest.fn() };
  let scheduler: OfferExpiryScheduler;

  beforeEach(() => {
    jest.clearAllMocks();
    notifications.createForUser.mockResolvedValue({});
    scheduler = new OfferExpiryScheduler(prisma, notifications);
  });

  it('sin ofertas vencidas no avisa a nadie', async () => {
    prisma.$queryRaw.mockResolvedValue([]);
    await expect(scheduler.expireOffers()).resolves.toBe(0);
    expect(prisma.commerce.findMany).not.toHaveBeenCalled();
    expect(notifications.createForUser).not.toHaveBeenCalled();
  });

  it('cierra las vencidas y avisa una vez por dueño, solo a la bandeja', async () => {
    prisma.$queryRaw.mockResolvedValue([
      { id: 'a', name: 'Pan', commerceId: 'c1', price: 10 },
      { id: 'b', name: 'Queso', commerceId: 'c1', price: 5 },
      { id: 'c', name: 'Café', commerceId: 'c2', price: 3 },
    ]);
    prisma.commerce.findMany.mockResolvedValue([
      { id: 'c1', userId: 'u1' },
      { id: 'c2', userId: 'u2' },
    ]);
    await expect(scheduler.expireOffers()).resolves.toBe(3);
    expect(notifications.createForUser).toHaveBeenCalledTimes(2);
    expect(notifications.createForUser).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({
        message: expect.stringContaining('Pan, Queso'),
      }),
      { push: false }
    );
  });

  it('un fallo al avisar no tumba el cierre de ofertas', async () => {
    prisma.$queryRaw.mockResolvedValue([
      { id: 'a', name: 'Pan', commerceId: 'c1', price: 10 },
    ]);
    prisma.commerce.findMany.mockResolvedValue([{ id: 'c1', userId: 'u1' }]);
    notifications.createForUser.mockRejectedValue(new Error('x'));
    await expect(scheduler.expireOffers()).resolves.toBe(1);
  });

  it('handleExpiredOffers no lanza si la base falla', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('db'));
    await expect(scheduler.handleExpiredOffers()).resolves.toBeUndefined();
  });
});
