import { AppointmentReminderScheduler } from '../../domains/operations/appointments/appointment-reminder.scheduler';

describe('AppointmentReminderScheduler', () => {
  const now = new Date('2026-12-10T15:00:00Z');
  const flush = () => new Promise((r) => setImmediate(r));
  let prisma: any;
  let notifications: any;
  let scheduler: AppointmentReminderScheduler;

  beforeEach(() => {
    prisma = { appointment: { findMany: jest.fn().mockResolvedValue([]) } };
    notifications = {
      notifyAppointmentSoon: jest.fn().mockResolvedValue(undefined),
    };
    scheduler = new AppointmentReminderScheduler(prisma, notifications);
  });

  it('busca reservas PENDING/CONFIRMED en la ventana de ~1 hora', async () => {
    await scheduler.remindUpcoming(now);

    const where = prisma.appointment.findMany.mock.calls[0][0].where;
    expect(where.status).toEqual({ in: ['PENDING', 'CONFIRMED'] });
    expect(where.date.lte).toEqual(new Date('2026-12-10T16:00:00Z'));
    expect(where.date.gt).toEqual(new Date('2026-12-10T15:45:00Z'));
  });

  it('avisa al negocio de cada reserva próxima', async () => {
    const date = new Date('2026-12-10T15:55:00Z');
    prisma.appointment.findMany.mockResolvedValue([
      { commerceId: 'c1', customerName: 'Ana', date, partySize: 4 },
    ]);

    const n = await scheduler.remindUpcoming(now);
    await flush();

    expect(n).toBe(1);
    expect(notifications.notifyAppointmentSoon).toHaveBeenCalledWith(
      'c1',
      'Ana',
      date,
      4
    );
  });

  it('un fallo al avisar no rompe el recordatorio', async () => {
    prisma.appointment.findMany.mockResolvedValue([
      { commerceId: 'c1', customerName: 'Ana', date: now, partySize: 2 },
    ]);
    notifications.notifyAppointmentSoon.mockRejectedValue(new Error('boom'));

    await expect(scheduler.remindUpcoming(now)).resolves.toBe(1);
    await flush();
  });
});
