import { ReorderReminderScheduler } from '../../domains/commerce-core/catalog/reorder-reminder.scheduler';

const DAY = 24 * 60 * 60 * 1000;

describe('ReorderReminderScheduler', () => {
  const prisma: any = {
    catalogOrder: { findMany: jest.fn(), updateMany: jest.fn() },
    commerce: { findMany: jest.fn() },
    user: { findMany: jest.fn() },
  };
  const notifications: any = { notifyReorderReminder: jest.fn() };
  let scheduler: ReorderReminderScheduler;
  const now = new Date('2026-12-27T14:00:00Z');
  const ago = (d: number) => new Date(now.getTime() - d * DAY);

  const row = (
    id: string,
    requesterId: string,
    daysAgo: number,
    over: any = {}
  ) => ({
    id,
    requesterId,
    commerceId: 'c1',
    commerceName: 'Panadería Ana',
    status: 'CLOSED',
    createdAt: ago(daysAgo),
    reorderReminderSentAt: null,
    ...over,
  });
  // Dos pedidos cada 14 días → hoy toca.
  const habit = (buyer: string, suffix = '') => [
    row(`b${suffix}-${buyer}`, buyer, 14),
    row(`a${suffix}-${buyer}`, buyer, 28),
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.commerce.findMany.mockResolvedValue([{ id: 'c1', userId: 'owner' }]);
    prisma.user.findMany.mockImplementation(async ({ where }: any) =>
      where.id.in.map((id: string) => ({ id }))
    );
    prisma.catalogOrder.updateMany.mockResolvedValue({ count: 1 });
    notifications.notifyReorderReminder.mockResolvedValue({});
    scheduler = new ReorderReminderScheduler(prisma, notifications);
  });

  it('avisa a quien ya cumplió su ritmo, con el pedido a repetir', async () => {
    prisma.catalogOrder.findMany.mockResolvedValue(habit('u1'));
    expect(await scheduler.sendReminders(now)).toBe(1);
    expect(notifications.notifyReorderReminder).toHaveBeenCalledWith('u1', {
      storeName: 'Panadería Ana',
      daysSince: 14,
      orderId: 'b-u1',
    });
    expect(prisma.catalogOrder.updateMany).toHaveBeenCalledWith({
      where: { id: 'b-u1', reorderReminderSentAt: null },
      data: { reorderReminderSentAt: now },
    });
  });

  it('no avisa dos veces del mismo pedido', async () => {
    const rows = habit('u1');
    rows[0].reorderReminderSentAt = ago(1) as any;
    prisma.catalogOrder.findMany.mockResolvedValue(rows);
    expect(await scheduler.sendReminders(now)).toBe(0);
    expect(notifications.notifyReorderReminder).not.toHaveBeenCalled();
  });

  it('respeta los días mínimos entre avisos a la misma persona', async () => {
    const rows = [
      ...habit('u1'),
      // aviso reciente por otra tienda
      row('z', 'u1', 20, {
        commerceId: 'c2',
        reorderReminderSentAt: ago(1),
      }),
    ];
    prisma.catalogOrder.findMany.mockResolvedValue(rows);
    expect(await scheduler.sendReminders(now)).toBe(0);
  });

  it('si otra corrida ya reservó el pedido, no avisa', async () => {
    prisma.catalogOrder.findMany.mockResolvedValue(habit('u1'));
    prisma.catalogOrder.updateMany.mockResolvedValue({ count: 0 });
    expect(await scheduler.sendReminders(now)).toBe(0);
    expect(notifications.notifyReorderReminder).not.toHaveBeenCalled();
  });

  it('no recomienda tiendas ocultas ni avisa a cuentas suspendidas ni al dueño de la tienda', async () => {
    prisma.catalogOrder.findMany.mockResolvedValue([
      ...habit('u1'),
      ...habit('u2'),
      ...habit('owner'),
    ]);
    prisma.user.findMany.mockResolvedValue([{ id: 'u1' }, { id: 'owner' }]);
    expect(await scheduler.sendReminders(now)).toBe(1);
    expect(notifications.notifyReorderReminder).toHaveBeenCalledTimes(1);
    expect(notifications.notifyReorderReminder.mock.calls[0][0]).toBe('u1');

    jest.clearAllMocks();
    prisma.catalogOrder.updateMany.mockResolvedValue({ count: 1 });
    prisma.catalogOrder.findMany.mockResolvedValue(habit('u1'));
    prisma.commerce.findMany.mockResolvedValue([]); // tienda oculta
    expect(await scheduler.sendReminders(now)).toBe(0);
  });

  it('una persona recibe un solo aviso por corrida: el de la tienda con más días sin pedir', async () => {
    const rows = [
      ...habit('u1'),
      row('b2', 'u1', 20, { commerceId: 'c2', commerceName: 'Frutería Luis' }),
      row('a2', 'u1', 40, { commerceId: 'c2', commerceName: 'Frutería Luis' }),
    ];
    prisma.catalogOrder.findMany.mockResolvedValue(rows);
    prisma.commerce.findMany.mockResolvedValue([
      { id: 'c1', userId: 'owner' },
      { id: 'c2', userId: 'owner2' },
    ]);
    expect(await scheduler.sendReminders(now)).toBe(1);
    expect(notifications.notifyReorderReminder).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ storeName: 'Frutería Luis', daysSince: 20 })
    );
  });

  it('sin pedidos no consulta nada más, y un fallo al notificar no frena el resto', async () => {
    prisma.catalogOrder.findMany.mockResolvedValue([]);
    expect(await scheduler.sendReminders(now)).toBe(0);
    expect(prisma.commerce.findMany).not.toHaveBeenCalled();

    prisma.catalogOrder.findMany.mockResolvedValue([
      ...habit('u1'),
      ...habit('u2'),
    ]);
    notifications.notifyReorderReminder
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({});
    expect(await scheduler.sendReminders(now)).toBe(1);
  });
});
