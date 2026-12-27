import {
  ledgerPhone,
  ledgerPhoneTail,
  verifiedContacts,
} from '../../domains/money/accounts/ledger.util';
import { MyLedgerService } from '../../domains/money/accounts/my-ledger.service';
import { DebtReminderScheduler } from '../../domains/money/accounts/debt-reminder.scheduler';
import { NotificationsService } from '../../domains/engagement/notifications/notifications.service';

describe('ledgerPhone', () => {
  it.each([
    ['0412-123 4567', '+584121234567'],
    ['+58 412 1234567', '+584121234567'],
    ['584121234567', '+584121234567'],
    ['00584121234567', '+584121234567'],
    ['4121234567', '+584121234567'],
  ])('%s → %s', (raw, e164) => {
    expect(ledgerPhone(raw)).toBe(e164);
  });
  it('lo que no es móvil venezolano no enlaza a nadie', () => {
    for (const raw of [
      '',
      null,
      undefined,
      '12345',
      '0212-1234567',
      '+1 305 555 0100',
    ])
      expect(ledgerPhone(raw as any)).toBeNull();
  });
  it('los 10 dígitos nacionales', () => {
    expect(ledgerPhoneTail('+584121234567')).toBe('4121234567');
  });
});

describe('verifiedContacts', () => {
  const base = {
    phone: '+584121234567',
    phoneVerifiedAt: new Date(),
    email: 'Ana@Mail.com ',
    emailVerified: true,
  };
  it('usa solo lo verificado', () => {
    expect(verifiedContacts(base)).toEqual({
      phone: '+584121234567',
      email: 'ana@mail.com',
    });
    expect(
      verifiedContacts({ ...base, phoneVerifiedAt: null, emailVerified: false })
    ).toEqual({ phone: null, email: null });
  });
});

const rec = (over: any = {}) => ({
  id: 'r1',
  description: 'Fiado de víveres',
  currencyCode: 'USD',
  amount: 20,
  paidAmount: 5,
  amountUsd: 20,
  dueDate: new Date('2026-12-20T00:00:00Z'),
  status: 'PENDING',
  commerce: { id: 'c1', name: 'Bodega Ana', slug: 'ana' },
  ...over,
});

describe('MyLedgerService', () => {
  const prisma: any = {
    user: { findUnique: jest.fn() },
    $queryRaw: jest.fn(),
    customer: { findMany: jest.fn() },
    accountReceivable: { findMany: jest.fn() },
  };
  const service = new MyLedgerService(prisma);
  const verifiedUser = {
    phone: '+584121234567',
    phoneVerifiedAt: new Date(),
    email: 'a@b.com',
    emailVerified: false,
  };
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$queryRaw.mockResolvedValue([{ id: 'cu1' }]);
    prisma.customer.findMany.mockResolvedValue([]);
  });

  it('sin teléfono ni correo verificados no muestra nada ni consulta deudas', async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...verifiedUser,
      phoneVerifiedAt: null,
    });
    expect(await service.getMyLedger('u1')).toEqual({
      data: [],
      totalUsd: 0,
      verified: false,
    });
    expect(prisma.accountReceivable.findMany).not.toHaveBeenCalled();
  });

  it('agrupa por comercio, calcula saldos y marca lo vencido', async () => {
    prisma.user.findUnique.mockResolvedValue(verifiedUser);
    prisma.accountReceivable.findMany.mockResolvedValue([
      rec(),
      rec({
        id: 'r2',
        amount: 10,
        paidAmount: 0,
        amountUsd: 10,
        dueDate: null,
      }),
      rec({ id: 'r3', amount: 8, paidAmount: 8, amountUsd: 8 }), // saldada
      rec({
        id: 'r4',
        amount: 30,
        paidAmount: 0,
        amountUsd: 30,
        commerce: { id: 'c2', name: 'Farmacia Luis', slug: null },
      }),
    ]);
    const res = await service.getMyLedger(
      'u1',
      new Date('2026-12-27T12:00:00Z')
    );
    expect(res.verified).toBe(true);
    expect(res.data.map((s) => [s.commerceName, s.totalUsd])).toEqual([
      ['Farmacia Luis', 30],
      ['Bodega Ana', 25],
    ]);
    const ana = res.data[1];
    expect(ana.debts).toHaveLength(2);
    expect(ana.debts[0]).toMatchObject({ balance: 15, isOverdue: true });
    expect(ana.debts[1].isOverdue).toBe(false);
    expect(res.totalUsd).toBe(55);
    expect(
      prisma.accountReceivable.findMany.mock.calls[0][0].where
    ).toMatchObject({
      customerId: { in: ['cu1'] },
    });
  });

  it('sin clientes que coincidan, lista vacía (pero verificado)', async () => {
    prisma.user.findUnique.mockResolvedValue(verifiedUser);
    prisma.$queryRaw.mockResolvedValue([]);
    expect(await service.getMyLedger('u1')).toEqual({
      data: [],
      totalUsd: 0,
      verified: true,
    });
  });

  it('con correo verificado también busca por correo', async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...verifiedUser,
      phoneVerifiedAt: null,
      emailVerified: true,
      email: 'A@B.com',
    });
    prisma.customer.findMany.mockResolvedValue([{ id: 'cu9' }]);
    prisma.accountReceivable.findMany.mockResolvedValue([]);
    await service.getMyLedger('u1');
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(prisma.customer.findMany.mock.calls[0][0].where.email).toEqual({
      equals: 'a@b.com',
      mode: 'insensitive',
    });
  });
});

describe('DebtReminderScheduler', () => {
  const prisma: any = {
    accountReceivable: { findMany: jest.fn() },
    user: { findMany: jest.fn() },
    notification: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const notifications = { notifyDebtDueSoon: jest.fn().mockResolvedValue({}) };
  const scheduler = new DebtReminderScheduler(prisma, notifications as any);
  const now = new Date('2026-12-27T15:00:00Z');
  const row = (over: any = {}) => ({
    amount: 20,
    paidAmount: 10,
    amountUsd: 20,
    commerce: { name: 'Bodega Ana' },
    customer: { phone: '0412-123 4567', email: null },
    ...over,
  });
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.notification.findMany.mockResolvedValue([]);
  });

  it('avisa una vez por persona, sumando sus cuentas por vencer', async () => {
    prisma.accountReceivable.findMany.mockResolvedValue([
      row(),
      row({ commerce: { name: 'Farmacia Luis' } }),
    ]);
    prisma.user.findMany.mockResolvedValue([
      {
        id: 'u1',
        phone: '+584121234567',
        phoneVerifiedAt: new Date(),
        email: 'x@y.com',
      },
    ]);
    expect(await scheduler.sendReminders(now)).toBe(1);
    expect(notifications.notifyDebtDueSoon).toHaveBeenCalledWith('u1', {
      count: 2,
      totalUsd: 20,
      stores: ['Bodega Ana', 'Farmacia Luis'],
    });
    const where = prisma.user.findMany.mock.calls[0][0].where;
    expect(where.OR[0]).toMatchObject({
      phoneVerifiedAt: { not: null },
      phone: { in: ['+584121234567'] },
    });
  });

  it('no repite dentro de la ventana ni avisa cuentas saldadas', async () => {
    prisma.accountReceivable.findMany.mockResolvedValue([row()]);
    prisma.user.findMany.mockResolvedValue([
      {
        id: 'u1',
        phone: '+584121234567',
        phoneVerifiedAt: new Date(),
        email: 'x@y.com',
      },
    ]);
    prisma.notification.findMany.mockResolvedValue([{ userId: 'u1' }]);
    expect(await scheduler.sendReminders(now)).toBe(0);
    expect(prisma.notification.findMany.mock.calls[0][0].where.title).toBe(
      NotificationsService.DEBT_DUE_TITLE
    );

    prisma.notification.findMany.mockResolvedValue([]);
    prisma.accountReceivable.findMany.mockResolvedValue([
      row({ paidAmount: 20 }),
    ]);
    expect(await scheduler.sendReminders(now)).toBe(0);
  });

  it('sin contacto legible o sin cuenta coincidente no avisa a nadie', async () => {
    prisma.accountReceivable.findMany.mockResolvedValue([
      row({ customer: { phone: '0212-555', email: null } }),
    ]);
    expect(await scheduler.sendReminders(now)).toBe(0);
    expect(prisma.user.findMany).not.toHaveBeenCalled();

    prisma.accountReceivable.findMany.mockResolvedValue([row()]);
    prisma.user.findMany.mockResolvedValue([]);
    expect(await scheduler.sendReminders(now)).toBe(0);
  });

  it('un teléfono sin verificar en la cuenta no recibe el aviso', async () => {
    prisma.accountReceivable.findMany.mockResolvedValue([row()]);
    prisma.user.findMany.mockResolvedValue([
      {
        id: 'u1',
        phone: '+584121234567',
        phoneVerifiedAt: null,
        email: 'x@y.com',
      },
    ]);
    expect(await scheduler.sendReminders(now)).toBe(0);
  });
});
