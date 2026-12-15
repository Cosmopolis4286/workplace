import { CatalogFreshnessScheduler } from '../../domains/commerce-core/catalog/catalog-freshness.scheduler';

describe('CatalogFreshnessScheduler', () => {
  const now = new Date('2026-12-15T14:00:00Z');
  function build(opts: { stale?: any[]; commerces?: any[]; recent?: any[] }) {
    const prisma: any = {
      product: { groupBy: jest.fn().mockResolvedValue(opts.stale ?? []) },
      commerce: { findMany: jest.fn().mockResolvedValue(opts.commerces ?? []) },
      notification: {
        findMany: jest.fn().mockResolvedValue(opts.recent ?? []),
      },
    };
    const notifications: any = {
      notifyCatalogStale: jest.fn().mockResolvedValue(undefined),
    };
    return {
      prisma,
      notifications,
      scheduler: new CatalogFreshnessScheduler(prisma, notifications),
    };
  }
  const stale = [
    { commerceId: 'c1', _max: { updatedAt: new Date('2026-12-01T00:00:00Z') } },
    { commerceId: 'c2', _max: { updatedAt: new Date('2026-12-05T00:00:00Z') } },
  ];

  it('no hace nada si ningún catálogo está viejo', async () => {
    const { scheduler, notifications } = build({});
    expect(await scheduler.sendReminders(now)).toBe(0);
    expect(notifications.notifyCatalogStale).not.toHaveBeenCalled();
  });

  it('avisa una vez por dueño, con los días sin actualizar', async () => {
    const { scheduler, notifications } = build({
      stale,
      commerces: [
        { id: 'c1', name: 'Abasto Luz', userId: 'u1' },
        { id: 'c2', name: 'Otra tienda', userId: 'u1' }, // mismo dueño
      ],
    });
    expect(await scheduler.sendReminders(now)).toBe(1);
    expect(notifications.notifyCatalogStale).toHaveBeenCalledWith(
      'u1',
      'Abasto Luz',
      14
    );
  });

  it('no insiste con quien ya recibió el aviso hace poco', async () => {
    const { scheduler, notifications } = build({
      stale,
      commerces: [{ id: 'c1', name: 'Abasto Luz', userId: 'u1' }],
      recent: [{ userId: 'u1' }],
    });
    expect(await scheduler.sendReminders(now)).toBe(0);
    expect(notifications.notifyCatalogStale).not.toHaveBeenCalled();
  });
});
