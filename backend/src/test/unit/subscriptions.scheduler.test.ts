import { SubscriptionsScheduler } from '../../domains/money/plans/subscriptions.scheduler';

describe('SubscriptionsScheduler.activateScheduled', () => {
  const now = new Date('2026-12-10T05:00:00Z');
  let prisma: any;
  let scheduler: SubscriptionsScheduler;

  beforeEach(() => {
    prisma = {
      subscription: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    scheduler = new SubscriptionsScheduler(prisma);
  });

  it('activa el plan programado cuando el anterior ya venció', async () => {
    prisma.subscription.findMany.mockResolvedValue([
      { id: 'sched-1', userId: 'u1' },
    ]);
    prisma.subscription.findFirst.mockResolvedValue(null);

    await scheduler.activateScheduled(now);

    expect(prisma.subscription.update).toHaveBeenCalledWith({
      where: { id: 'sched-1' },
      data: { status: 'ACTIVE' },
    });
  });

  it('si el usuario ya tiene otro plan vigente (renovó o subió), el programado se descarta', async () => {
    prisma.subscription.findMany.mockResolvedValue([
      { id: 'sched-1', userId: 'u1' },
    ]);
    prisma.subscription.findFirst.mockResolvedValue({ id: 'renewed' });

    await scheduler.activateScheduled(now);

    expect(prisma.subscription.update).toHaveBeenCalledWith({
      where: { id: 'sched-1' },
      data: { status: 'CANCELLED' },
    });
  });

  it('solo toma los programados que ya llegaron a su fecha', async () => {
    prisma.subscription.findMany.mockResolvedValue([]);

    await scheduler.activateScheduled(now);

    expect(prisma.subscription.findMany).toHaveBeenCalledWith({
      where: { status: 'SCHEDULED', startAt: { lte: now } },
      select: { id: true, userId: true },
    });
    expect(prisma.subscription.update).not.toHaveBeenCalled();
  });

  it('expireSubscriptions vence primero y luego activa los programados', async () => {
    prisma.subscription.updateMany.mockResolvedValue({ count: 1 });
    prisma.subscription.findMany.mockResolvedValue([]);

    await scheduler.expireSubscriptions();

    expect(
      prisma.subscription.updateMany.mock.invocationCallOrder[0]
    ).toBeLessThan(prisma.subscription.findMany.mock.invocationCallOrder[0]);
  });
});
