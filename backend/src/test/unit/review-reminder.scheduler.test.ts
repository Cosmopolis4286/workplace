import { ReviewReminderScheduler } from '../../domains/commerce-core/catalog/review-reminder.scheduler';

describe('ReviewReminderScheduler', () => {
  const prisma: any = {
    catalogOrder: { findMany: jest.fn(), updateMany: jest.fn() },
    commerce: { findMany: jest.fn() },
    review: { findMany: jest.fn() },
  };
  const notifications: any = { createForUser: jest.fn() };
  let scheduler: ReviewReminderScheduler;
  const now = new Date('2026-12-14T12:00:00Z');

  const order = (id: string, requesterId: string, commerceId = 'c1') => ({
    id,
    requesterId,
    commerceId,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.commerce.findMany.mockResolvedValue([
      {
        id: 'c1',
        name: 'Arepas Ana',
        userId: 'owner1',
        user: { username: 'ana' },
      },
    ]);
    prisma.review.findMany.mockResolvedValue([]);
    prisma.catalogOrder.updateMany.mockResolvedValue({ count: 1 });
    notifications.createForUser.mockResolvedValue({});
    scheduler = new ReviewReminderScheduler(prisma, notifications);
  });

  // 1ª llamada: pedidos candidatos; 2ª: recordatorios ya enviados.
  const withOrders = (candidates: any[], reminded: any[] = []) =>
    prisma.catalogOrder.findMany
      .mockResolvedValueOnce(candidates)
      .mockResolvedValueOnce(reminded);

  it('sin pedidos pendientes no hace nada', async () => {
    prisma.catalogOrder.findMany.mockResolvedValueOnce([]);
    await expect(scheduler.sendReminders(now)).resolves.toBe(0);
    expect(notifications.createForUser).not.toHaveBeenCalled();
  });

  it('busca pedidos cerrados entre 24 h y 14 días, aún sin avisar', async () => {
    prisma.catalogOrder.findMany.mockResolvedValueOnce([]);
    await scheduler.sendReminders(now);
    const where = prisma.catalogOrder.findMany.mock.calls[0][0].where;
    expect(where.status).toBe('CLOSED');
    expect(where.reviewReminderSentAt).toBeNull();
    expect(where.requesterId).toEqual({ not: null });
    const win = where.OR[0].statusUpdatedAt;
    expect(win.lte).toEqual(new Date('2026-12-13T12:00:00Z'));
    expect(win.gte).toEqual(new Date('2026-11-30T12:00:00Z'));
  });

  it('avisa al comprador con un enlace a las reseñas de la tienda', async () => {
    withOrders([order('o1', 'buyer1')]);
    await expect(scheduler.sendReminders(now)).resolves.toBe(1);
    expect(notifications.createForUser).toHaveBeenCalledWith(
      'buyer1',
      expect.objectContaining({
        type: 'REVIEW',
        link: '/p/ana?tab=reviews',
        message: expect.stringContaining('Arepas Ana'),
      })
    );
  });

  it('varios pedidos del mismo comprador en la misma tienda: un solo aviso', async () => {
    withOrders([order('o1', 'buyer1'), order('o2', 'buyer1')]);
    await expect(scheduler.sendReminders(now)).resolves.toBe(1);
    expect(notifications.createForUser).toHaveBeenCalledTimes(1);
    expect(prisma.catalogOrder.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['o1', 'o2'] }, reviewReminderSentAt: null },
      data: { reviewReminderSentAt: now },
    });
  });

  it('si ya reseñó la tienda no avisa, pero marca el pedido', async () => {
    withOrders([order('o1', 'buyer1')]);
    prisma.review.findMany.mockResolvedValue([
      { authorId: 'buyer1', targetId: 'owner1' },
    ]);
    await expect(scheduler.sendReminders(now)).resolves.toBe(0);
    expect(notifications.createForUser).not.toHaveBeenCalled();
    expect(prisma.catalogOrder.updateMany).toHaveBeenCalled();
  });

  it('si ya se le avisó por otro pedido de esa tienda no insiste', async () => {
    withOrders(
      [order('o2', 'buyer1')],
      [{ requesterId: 'buyer1', commerceId: 'c1' }]
    );
    await expect(scheduler.sendReminders(now)).resolves.toBe(0);
    expect(notifications.createForUser).not.toHaveBeenCalled();
  });

  it('no avisa al dueño de la tienda que se compró a sí mismo', async () => {
    withOrders([order('o1', 'owner1')]);
    await expect(scheduler.sendReminders(now)).resolves.toBe(0);
    expect(notifications.createForUser).not.toHaveBeenCalled();
  });

  it('si otra ejecución ya tomó el pedido, no lo vuelve a avisar', async () => {
    withOrders([order('o1', 'buyer1')]);
    prisma.catalogOrder.updateMany.mockResolvedValue({ count: 0 });
    await expect(scheduler.sendReminders(now)).resolves.toBe(0);
    expect(notifications.createForUser).not.toHaveBeenCalled();
  });

  it('un fallo al notificar a uno no frena a los demás', async () => {
    withOrders([order('o1', 'buyer1'), order('o2', 'buyer2')]);
    notifications.createForUser
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({});
    await expect(scheduler.sendReminders(now)).resolves.toBe(1);
    expect(notifications.createForUser).toHaveBeenCalledTimes(2);
  });
});
