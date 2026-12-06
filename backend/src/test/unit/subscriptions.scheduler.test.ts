import { SubscriptionsScheduler } from '../../domains/money/plans/subscriptions.scheduler';

describe('SubscriptionsScheduler', () => {
  const now = new Date('2026-12-10T05:00:00Z');
  let prisma: any;
  let notifications: any;
  let scheduler: SubscriptionsScheduler;

  beforeEach(() => {
    prisma = {
      subscription: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    notifications = {
      notifyPlanExpired: jest.fn().mockResolvedValue(undefined),
      notifyPlanChangeActivated: jest.fn().mockResolvedValue(undefined),
      notifyPlanExpiringSoon: jest.fn().mockResolvedValue(undefined),
    };
    scheduler = new SubscriptionsScheduler(prisma, notifications);
  });

  describe('activateScheduled', () => {
    it('activa el plan programado cuando el anterior ya venció', async () => {
      prisma.subscription.findMany.mockResolvedValue([
        { id: 'sched-1', userId: 'u1', plan: { name: 'Gratis' } },
      ]);
      prisma.subscription.findFirst.mockResolvedValue(null);

      const activated = await scheduler.activateScheduled(now);

      expect(prisma.subscription.update).toHaveBeenCalledWith({
        where: { id: 'sched-1' },
        data: { status: 'ACTIVE' },
      });
      expect(activated).toEqual([{ userId: 'u1', planName: 'Gratis' }]);
    });

    it('si el usuario ya tiene otro plan vigente, el programado se descarta', async () => {
      prisma.subscription.findMany.mockResolvedValue([
        { id: 'sched-1', userId: 'u1', plan: { name: 'Gratis' } },
      ]);
      prisma.subscription.findFirst.mockResolvedValue({ id: 'renewed' });

      const activated = await scheduler.activateScheduled(now);

      expect(prisma.subscription.update).toHaveBeenCalledWith({
        where: { id: 'sched-1' },
        data: { status: 'CANCELLED' },
      });
      expect(activated).toEqual([]);
    });

    it('solo toma los programados que ya llegaron a su fecha', async () => {
      await scheduler.activateScheduled(now);

      expect(prisma.subscription.findMany).toHaveBeenCalledWith({
        where: { status: 'SCHEDULED', startAt: { lte: now } },
        select: { id: true, userId: true, plan: { select: { name: true } } },
      });
      expect(prisma.subscription.update).not.toHaveBeenCalled();
    });
  });

  describe('expireSubscriptions', () => {
    const flush = () => new Promise((r) => setImmediate(r));

    it('vence primero y luego activa los programados', async () => {
      prisma.subscription.findMany
        .mockResolvedValueOnce([
          { id: 's1', userId: 'u1', plan: { name: 'Pro', price: 10 } },
        ])
        .mockResolvedValue([]);

      await scheduler.expireSubscriptions();

      expect(prisma.subscription.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['s1'] } },
        data: { status: 'EXPIRED' },
      });
      expect(
        prisma.subscription.updateMany.mock.invocationCallOrder[0]
      ).toBeLessThan(prisma.subscription.findMany.mock.invocationCallOrder[1]);
    });

    it('avisa del vencimiento de un plan de pago', async () => {
      prisma.subscription.findMany
        .mockResolvedValueOnce([
          { id: 's1', userId: 'u1', plan: { name: 'Pro', price: 10 } },
        ])
        .mockResolvedValue([]);

      await scheduler.expireSubscriptions();
      await flush();

      expect(notifications.notifyPlanExpired).toHaveBeenCalledWith('u1', 'Pro');
    });

    it('no avisa del vencimiento de un plan gratuito', async () => {
      prisma.subscription.findMany
        .mockResolvedValueOnce([
          { id: 's1', userId: 'u1', plan: { name: 'Gratis', price: 0 } },
        ])
        .mockResolvedValue([]);

      await scheduler.expireSubscriptions();
      await flush();

      expect(notifications.notifyPlanExpired).not.toHaveBeenCalled();
    });

    it('quien pasa al plan programado recibe ese aviso y no el de vencido', async () => {
      prisma.subscription.findMany
        .mockResolvedValueOnce([
          { id: 's1', userId: 'u1', plan: { name: 'Pro', price: 10 } },
        ])
        .mockResolvedValueOnce([
          { id: 'sched-1', userId: 'u1', plan: { name: 'Gratis' } },
        ])
        .mockResolvedValue([]);
      prisma.subscription.findFirst.mockResolvedValue(null);

      await scheduler.expireSubscriptions();
      await flush();

      expect(notifications.notifyPlanChangeActivated).toHaveBeenCalledWith(
        'u1',
        'Gratis'
      );
      expect(notifications.notifyPlanExpired).not.toHaveBeenCalled();
    });
  });

  describe('warnExpiringSoon', () => {
    const flush = () => new Promise((r) => setImmediate(r));

    it('avisa a los planes de pago que vencen en ~3 días', async () => {
      const endAt = new Date('2026-12-13T03:00:00Z');
      prisma.subscription.findMany.mockResolvedValue([
        { userId: 'u1', endAt, plan: { name: 'Pro' } },
      ]);

      const count = await scheduler.warnExpiringSoon(now);
      await flush();

      expect(count).toBe(1);
      expect(notifications.notifyPlanExpiringSoon).toHaveBeenCalledWith(
        'u1',
        'Pro',
        endAt
      );
      const where = prisma.subscription.findMany.mock.calls[0][0].where;
      expect(where.plan).toEqual({ price: { gt: 0 } });
      expect(where.endAt.lte).toEqual(new Date('2026-12-13T05:00:00Z'));
      expect(where.endAt.gt).toEqual(new Date('2026-12-12T05:00:00Z'));
    });
  });
});
