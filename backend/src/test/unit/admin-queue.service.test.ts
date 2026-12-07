import { Role } from '@prisma/client';
import { AdminQueueService } from '../../domains/platform/admin-queue/admin-queue.service';

function delegate(count: number, oldest?: string) {
  return {
    count: jest.fn().mockResolvedValue(count),
    findFirst: jest
      .fn()
      .mockResolvedValue(oldest ? { createdAt: new Date(oldest) } : null),
  };
}

describe('AdminQueueService', () => {
  let prisma: any;
  let permissions: { hasEffectivePermission: jest.Mock };
  let service: AdminQueueService;
  const env = { ...process.env };

  beforeEach(() => {
    prisma = {
      identityVerification: delegate(2, '2026-12-01T00:00:00Z'),
      manualPaymentReport: delegate(3, '2026-11-28T00:00:00Z'),
      walletWithdrawalRequest: delegate(1, '2026-12-02T00:00:00Z'),
      usageCreditPurchase: delegate(0),
      escrowDispute: delegate(1, '2026-12-03T00:00:00Z'),
      rideDriverProfile: delegate(0),
      proposedCategory: delegate(4, '2026-12-04T00:00:00Z'),
      report: delegate(0),
      externalPaymentWebhookEvent: {
        count: jest.fn().mockResolvedValue(2),
        findFirst: jest
          .fn()
          .mockResolvedValue({ receivedAt: new Date('2026-12-06T00:00:00Z') }),
      },
      systemLog: delegate(5, '2026-12-05T00:00:00Z'),
    };
    permissions = { hasEffectivePermission: jest.fn().mockResolvedValue(true) };
    service = new AdminQueueService(prisma, permissions as any);
    delete process.env.PROTECTED_PAYMENTS_ENABLED;
    delete process.env.USAGE_CREDITS_ENABLED;
  });

  afterEach(() => {
    process.env = { ...env };
  });

  const keys = (items: { key: string }[]) => items.map((i) => i.key);

  it('con los interruptores apagados no cuenta retiros, créditos ni disputas', async () => {
    const items = await service.getQueue({ id: 'a', role: Role.SUPERADMIN });
    expect(keys(items)).not.toContain('withdrawals');
    expect(keys(items)).not.toContain('credits');
    expect(keys(items)).not.toContain('disputes');
    expect(prisma.walletWithdrawalRequest.count).not.toHaveBeenCalled();
  });

  it('con Pago Protegido encendido suma retiros y disputas', async () => {
    process.env.PROTECTED_PAYMENTS_ENABLED = 'true';
    const items = await service.getQueue({ id: 'a', role: Role.SUPERADMIN });
    expect(keys(items)).toEqual(
      expect.arrayContaining(['withdrawals', 'disputes'])
    );
  });

  it('un ADMIN sin el permiso no ve (ni cuenta) esa fila', async () => {
    permissions.hasEffectivePermission.mockImplementation(
      async (_u: string, _r: Role, key: string) => key !== 'billing_admin:view'
    );
    const items = await service.getQueue({ id: 'ad', role: Role.ADMIN });
    expect(keys(items)).not.toContain('payments');
    expect(prisma.manualPaymentReport.count).not.toHaveBeenCalled();
    expect(keys(items)).toContain('kyc');
  });

  it('los errores del sistema solo los ve SUPERADMIN, con enlace filtrado', async () => {
    const sup = await service.getQueue({ id: 'a', role: Role.SUPERADMIN });
    expect(sup.find((i) => i.key === 'systemErrors')).toMatchObject({
      count: 5,
      to: '/logs?level=ERROR',
    });
    const adm = await service.getQueue({ id: 'ad', role: Role.ADMIN });
    expect(keys(adm)).not.toContain('systemErrors');
    expect(prisma.systemLog.count).toHaveBeenCalledTimes(1);
  });

  it('los pagos, retiros y créditos abren su pestaña', async () => {
    process.env.PROTECTED_PAYMENTS_ENABLED = 'true';
    process.env.USAGE_CREDITS_ENABLED = 'true';
    const items = await service.getQueue({ id: 'a', role: Role.SUPERADMIN });
    const to = (k: string) => items.find((i) => i.key === k)?.to;
    expect(to('payments')).toBe('/billing-admin?tab=payments');
    expect(to('withdrawals')).toBe('/billing-admin?tab=withdrawals');
    expect(to('credits')).toBe('/billing-admin?tab=credits');
    expect(to('webhooks')).toBe('/billing-admin?tab=webhooks');
    expect(items.find((i) => i.key === 'webhooks')).toMatchObject({
      count: 2,
      oldestAt: '2026-12-06T00:00:00.000Z',
    });
  });

  it('SUPERADMIN no consulta permisos', async () => {
    await service.getQueue({ id: 'a', role: Role.SUPERADMIN });
    expect(permissions.hasEffectivePermission).not.toHaveBeenCalled();
  });

  it('ordena por antigüedad y deja lo vacío al final', async () => {
    const items = await service.getQueue({ id: 'a', role: Role.SUPERADMIN });
    expect(items[0]).toMatchObject({ key: 'payments', count: 3 });
    const counts = items.map((i) => i.count > 0);
    expect(counts.indexOf(false)).toBeGreaterThan(counts.lastIndexOf(true));
  });
});
