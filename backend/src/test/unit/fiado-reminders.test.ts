import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AccountReceivablesService } from '../../domains/money/accounts/account-receivables.service';
import { ReceivablesOverdueScheduler } from '../../domains/money/accounts/receivables-overdue.scheduler';
import { NotificationsService } from '../../domains/engagement/notifications/notifications.service';

const D = (n: number | string) => new Prisma.Decimal(n);

describe('Fiado con recordatorios — libro por cliente', () => {
  const prisma: any = {
    accountReceivable: { findMany: jest.fn() },
    customer: { updateMany: jest.fn() },
  };
  const service = new AccountReceivablesService(
    prisma,
    {} as any,
    { t: jest.fn() } as any
  );

  beforeEach(() => jest.clearAllMocks());

  const row = (over: any = {}) => ({
    amount: D(10),
    paidAmount: D(0),
    amountUsd: D(10),
    createdAt: new Date('2026-12-01T00:00:00Z'),
    dueDate: null,
    status: 'PENDING',
    customer: {
      id: 'k1',
      name: 'Ana',
      phone: '04141234567',
      creditLimitUsd: null,
      fiadoRemindedAt: null,
    },
    payments: [],
    ...over,
  });

  it('cuenta las cuentas vencidas y los días del atraso más viejo', async () => {
    prisma.accountReceivable.findMany.mockResolvedValue([
      row({ dueDate: new Date('2020-01-01T00:00:00Z') }),
      row({ dueDate: new Date('2999-01-01T00:00:00Z') }),
    ]);
    const { customers } = await service.ledgerByCustomer('c1');
    expect(customers[0].openCount).toBe(2);
    expect(customers[0].overdueCount).toBe(1);
    expect(customers[0].maxDaysOverdue).toBeGreaterThan(365);
  });

  it('sin fecha de vencimiento no hay atraso', async () => {
    prisma.accountReceivable.findMany.mockResolvedValue([row()]);
    const { customers } = await service.ledgerByCustomer('c1');
    expect(customers[0].overdueCount).toBe(0);
    expect(customers[0].maxDaysOverdue).toBe(0);
  });

  it('expone cuándo se le recordó por última vez, sin filtrar el campo interno', async () => {
    const when = new Date('2026-12-10T12:00:00Z');
    prisma.accountReceivable.findMany.mockResolvedValue([
      row({ customer: { ...row().customer, fiadoRemindedAt: when } }),
    ]);
    const { customers } = await service.ledgerByCustomer('c1');
    expect(customers[0].lastRemindedAt).toEqual(when);
    expect((customers[0].customer as any).fiadoRemindedAt).toBeUndefined();
  });

  it('marcar recordatorio solo afecta a clientes del propio comercio', async () => {
    prisma.customer.updateMany.mockResolvedValue({ count: 1 });
    await service.markCustomerReminded('c1', 'k1');
    const arg = prisma.customer.updateMany.mock.calls[0][0];
    expect(arg.where).toEqual({ id: 'k1', commerceId: 'c1' });
    expect(arg.data.fiadoRemindedAt).toBeInstanceOf(Date);
  });

  it('un cliente de otro comercio no se puede marcar (404)', async () => {
    prisma.customer.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.markCustomerReminded('c1', 'otro')).rejects.toThrow(
      NotFoundException
    );
  });
});

describe('ReceivablesOverdueScheduler', () => {
  const now = new Date('2026-12-19T14:00:00Z');

  function build(opts: { rows?: any[]; commerces?: any[]; recent?: any[] }) {
    const prisma: any = {
      accountReceivable: {
        findMany: jest.fn().mockResolvedValue(opts.rows ?? []),
      },
      commerce: { findMany: jest.fn().mockResolvedValue(opts.commerces ?? []) },
      notification: {
        findMany: jest.fn().mockResolvedValue(opts.recent ?? []),
      },
    };
    const notifications: any = {
      notifyFiadoOverdue: jest.fn().mockResolvedValue(undefined),
    };
    return {
      prisma,
      notifications,
      scheduler: new ReceivablesOverdueScheduler(prisma, notifications),
    };
  }

  const r = (commerceId: string, customerId: string, usd = 10) => ({
    commerceId,
    customerId,
    amount: D(usd),
    paidAmount: D(0),
    amountUsd: D(usd),
  });

  it('no hace nada si no hay fiados vencidos', async () => {
    const { scheduler, notifications } = build({});
    expect(await scheduler.sendReminders(now)).toBe(0);
    expect(notifications.notifyFiadoOverdue).not.toHaveBeenCalled();
  });

  it('busca solo cuentas abiertas, vencidas y con cliente', async () => {
    const { scheduler, prisma } = build({});
    await scheduler.sendReminders(now);
    const where = prisma.accountReceivable.findMany.mock.calls[0][0].where;
    expect(where.status.in).toEqual(['PENDING', 'OVERDUE']);
    expect(where.dueDate.lt).toEqual(new Date('2026-12-19T00:00:00Z'));
    expect(where.customerId).toEqual({ not: null });
  });

  it('avisa una vez por dueño con clientes distintos y el total', async () => {
    const { scheduler, notifications } = build({
      rows: [r('c1', 'k1', 10), r('c1', 'k1', 5), r('c1', 'k2', 20)],
      commerces: [{ id: 'c1', userId: 'u1' }],
    });
    expect(await scheduler.sendReminders(now)).toBe(1);
    expect(notifications.notifyFiadoOverdue).toHaveBeenCalledWith('u1', 2, 35);
  });

  it('no insiste si ya se le avisó en los últimos días', async () => {
    const { scheduler, notifications, prisma } = build({
      rows: [r('c1', 'k1')],
      commerces: [{ id: 'c1', userId: 'u1' }],
      recent: [{ userId: 'u1' }],
    });
    expect(await scheduler.sendReminders(now)).toBe(0);
    expect(notifications.notifyFiadoOverdue).not.toHaveBeenCalled();
    const where = prisma.notification.findMany.mock.calls[0][0].where;
    expect(where.title).toBe(NotificationsService.FIADO_OVERDUE_TITLE);
  });

  it('un dueño con varias tiendas recibe un solo aviso', async () => {
    const { scheduler, notifications } = build({
      rows: [r('c1', 'k1'), r('c2', 'k2')],
      commerces: [
        { id: 'c1', userId: 'u1' },
        { id: 'c2', userId: 'u1' },
      ],
    });
    expect(await scheduler.sendReminders(now)).toBe(1);
    expect(notifications.notifyFiadoOverdue).toHaveBeenCalledTimes(1);
  });
});
