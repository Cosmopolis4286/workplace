import { Role } from '@prisma/client';
import {
  TodayService,
  ageSeverity,
} from '../../domains/engagement/today/today.service';

const HOUR = 3_600_000;
const d = (iso: string) => new Date(iso);

function delegate(count: number, field: string, oldest?: string) {
  return {
    count: jest.fn().mockResolvedValue(count),
    findFirst: jest
      .fn()
      .mockResolvedValue(oldest ? { [field]: d(oldest) } : null),
  };
}

describe('ageSeverity', () => {
  const now = d('2026-12-10T12:00:00Z').getTime();
  it('cada tipo tiene su reloj', () => {
    const ago = (ms: number) => new Date(now - ms);
    expect(ageSeverity(null, HOUR, 3 * HOUR, now)).toBe('normal');
    expect(ageSeverity(ago(10 * 60_000), HOUR, 3 * HOUR, now)).toBe('normal');
    expect(ageSeverity(ago(2 * HOUR), HOUR, 3 * HOUR, now)).toBe('late');
    expect(ageSeverity(ago(4 * HOUR), HOUR, 3 * HOUR, now)).toBe('overdue');
    expect(ageSeverity(ago(99 * HOUR), Infinity, Infinity, now)).toBe('normal');
  });
});

describe('TodayService', () => {
  let prisma: any;
  let commerce: { find: jest.Mock };
  let permissions: { hasEffectivePermission: jest.Mock };
  let service: TodayService;
  const pro = { id: 'u1', role: Role.PROFESIONAL };

  beforeEach(() => {
    prisma = {
      order: delegate(2, 'createdAt', '2026-01-01T00:00:00Z'),
      delivery: delegate(1, 'createdAt', '2026-01-01T00:00:00Z'),
      appointment: delegate(3, 'date'),
      serviceRequest: delegate(0, 'createdAt'),
      sellerStatement: { findMany: jest.fn().mockResolvedValue([]) },
    };
    commerce = { find: jest.fn().mockResolvedValue('c1') };
    permissions = { hasEffectivePermission: jest.fn().mockResolvedValue(true) };
    service = new TodayService(prisma, commerce as any, permissions as any);
  });

  const keys = (items: { key: string }[]) => items.map((i) => i.key);

  it('ADMIN, SUPERADMIN y NORMAL no reciben cola de vendedor', async () => {
    for (const role of [Role.ADMIN, Role.SUPERADMIN, Role.NORMAL]) {
      expect(await service.getToday({ id: 'x', role })).toEqual([]);
    }
  });

  it('sin Commerce solo cuenta lo que no depende de uno', async () => {
    commerce.find.mockResolvedValue(null);
    const items = await service.getToday(pro);
    expect(keys(items)).toEqual(['serviceRequests']);
    expect(prisma.order.count).not.toHaveBeenCalled();
  });

  it('filtra por comercio y por proveedor, nunca global', async () => {
    await service.getToday(pro);
    expect(prisma.order.count).toHaveBeenCalledWith({
      where: { commerceId: 'c1', status: 'PENDING' },
    });
    expect(prisma.serviceRequest.count).toHaveBeenCalledWith({
      where: { providerId: 'u1', status: 'PENDING' },
    });
    expect(prisma.sellerStatement.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ sellerUserId: 'u1' }),
      })
    );
  });

  it('sin el permiso de una pantalla no cuenta esa fila', async () => {
    permissions.hasEffectivePermission.mockImplementation(
      async (_u: string, _r: Role, key: string) => key !== 'delivery:view'
    );
    const items = await service.getToday(pro);
    expect(keys(items)).not.toContain('deliveries');
    expect(prisma.delivery.count).not.toHaveBeenCalled();
  });

  it('un pedido sin confirmar de hace meses es "overdue" y va primero', async () => {
    const items = await service.getToday(pro);
    expect(items[0]).toMatchObject({ key: 'orders', severity: 'overdue' });
    const flags = items.map((i) => i.count > 0);
    expect(flags.indexOf(false)).toBeGreaterThan(flags.lastIndexOf(true));
  });

  it('estado de cuenta: vencido o suspendido es overdue; lejano es normal', async () => {
    prisma.sellerStatement.findMany.mockResolvedValue([
      { dueAt: new Date(Date.now() - 2 * 24 * HOUR), status: 'OVERDUE' },
    ]);
    let b = (await service.getToday(pro)).find((i) => i.key === 'billing');
    expect(b).toMatchObject({ severity: 'overdue', count: 1 });
    expect(b?.hint).toContain('Venció hace');

    prisma.sellerStatement.findMany.mockResolvedValue([
      { dueAt: new Date(Date.now() + 5 * 24 * HOUR), status: 'ISSUED' },
    ]);
    b = (await service.getToday(pro)).find((i) => i.key === 'billing');
    expect(b?.severity).toBe('normal');
    expect(b?.hint).toContain('Vence en');

    prisma.sellerStatement.findMany.mockResolvedValue([
      { dueAt: new Date(Date.now() + 5 * 24 * HOUR), status: 'SUSPENDED' },
    ]);
    b = (await service.getToday(pro)).find((i) => i.key === 'billing');
    expect(b?.severity).toBe('overdue');
    expect(b?.hint).toContain('pausadas');
  });
});
