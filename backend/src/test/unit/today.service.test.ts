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
      catalogOrder: { findFirst: jest.fn().mockResolvedValue(null) },
      commerce: { findUnique: jest.fn().mockResolvedValue(null) },
      service: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    prisma.serviceRequest.findMany = jest.fn().mockResolvedValue([]);
    commerce = { find: jest.fn().mockResolvedValue('c1') };
    permissions = { hasEffectivePermission: jest.fn().mockResolvedValue(true) };
    service = new TodayService(prisma, commerce as any, permissions as any);
  });

  const keys = (items: { key: string }[]) => items.map((i) => i.key);

  it('ADMIN y SUPERADMIN no reciben cola de vendedor', async () => {
    for (const role of [Role.ADMIN, Role.SUPERADMIN]) {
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

  describe('tiempo de respuesta', () => {
    const rows = (hours: number[]) =>
      hours.map((h) => ({
        createdAt: new Date('2026-12-01T00:00:00Z'),
        statusUpdatedAt: new Date(
          Date.parse('2026-12-01T00:00:00Z') + h * HOUR
        ),
      }));

    it('con menos de 3 solicitudes no muestra promedio', async () => {
      prisma.serviceRequest.findMany.mockResolvedValue(rows([1, 2]));
      expect(keys(await service.getToday(pro))).not.toContain('responseTime');
    });

    it('promedia y avisa si tarda más de 12 h', async () => {
      prisma.serviceRequest.findMany.mockResolvedValue(rows([20, 20, 20]));
      const item = (await service.getToday(pro)).find(
        (i) => i.key === 'responseTime'
      );
      expect(item).toMatchObject({ metric: '20 h', severity: 'late' });
      expect(
        prisma.serviceRequest.findMany.mock.calls[0][0].where.providerId
      ).toBe('u1');
    });

    it('sin el permiso de solicitudes no se calcula', async () => {
      permissions.hasEffectivePermission.mockImplementation(
        async (_u: string, _r: Role, key: string) =>
          key !== 'service_requests:view'
      );
      expect(keys(await service.getToday(pro))).not.toContain('responseTime');
      expect(prisma.serviceRequest.findMany).not.toHaveBeenCalled();
    });
  });

  describe('cliente (NORMAL)', () => {
    const normal = { id: 'n1', role: Role.NORMAL };

    beforeEach(() => {
      prisma.user = {
        findUnique: jest
          .fn()
          .mockResolvedValue({ email: 'Ana@Correo.com', emailVerified: true }),
      };
      prisma.order.count.mockResolvedValue(2);
      prisma.delivery.findMany = jest.fn().mockResolvedValue([{ id: 'd1' }]);
      prisma.ride = {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'r1', serviceType: 'FREIGHT' }]),
      };
      prisma.serviceRequest.count.mockResolvedValue(1);
      prisma.serviceRequest.findFirst.mockResolvedValue({
        updatedAt: new Date(Date.now() - 4 * 24 * HOUR),
      });
      prisma.serviceRequest.count.mockImplementation(async ({ where }: any) =>
        where.status === 'COMPLETION_PENDING' ? 1 : 1
      );
    });

    it('resume lo que tiene en marcha, con la confirmación pendiente primero', async () => {
      const items = await service.getToday(normal);
      expect(items[0]).toMatchObject({
        key: 'completion',
        severity: 'overdue',
        waiting: true,
      });
      expect(keys(items)).toEqual(
        expect.arrayContaining(['orders', 'deliveries', 'rides', 'requests'])
      );
      const del = items.find((i) => i.key === 'deliveries');
      expect(del?.to).toBe('/delivery-tracking/d1');
      expect(items.find((i) => i.key === 'rides')?.hint).toContain('código');
    });

    it('ofrece repetir la última compra si el comercio tiene tienda', async () => {
      prisma.catalogOrder.findFirst.mockResolvedValue({
        commerceId: 'c9',
        commerceName: 'Panadería',
      });
      prisma.commerce.findUnique.mockResolvedValue({ slug: 'panaderia' });
      const items = await service.getToday(normal);
      expect(items[items.length - 1]).toMatchObject({
        key: 'reorder',
        to: '/loja/panaderia',
      });
      expect(
        prisma.catalogOrder.findFirst.mock.calls[0][0].where.requesterId
      ).toBe('n1');
    });

    it('ofrece pedir otra vez el último servicio si sigue publicado', async () => {
      prisma.serviceRequest.findFirst = jest
        .fn()
        .mockResolvedValue({ serviceId: 's7', serviceName: 'Plomería' });
      prisma.service = {
        findFirst: jest.fn().mockResolvedValue({ id: 's7' }),
      };
      const items = await service.getToday(normal);
      expect(items.find((i) => i.key === 'rerequest')).toMatchObject({
        to: '/servicio/s7',
      });
      expect(prisma.service.findFirst.mock.calls[0][0].where).toMatchObject({
        id: 's7',
        status: 'ACTIVE',
      });
    });

    it('si el servicio ya no está publicado no ofrece pedirlo', async () => {
      prisma.serviceRequest.findFirst = jest
        .fn()
        .mockResolvedValue({ serviceId: 's7', serviceName: 'Plomería' });
      prisma.service = { findFirst: jest.fn().mockResolvedValue(null) };
      expect(keys(await service.getToday(normal))).not.toContain('rerequest');
    });

    it('sin tienda pública no ofrece repetir', async () => {
      prisma.catalogOrder.findFirst.mockResolvedValue({
        commerceId: 'c9',
        commerceName: 'X',
      });
      prisma.commerce.findUnique.mockResolvedValue({ slug: null });
      expect(keys(await service.getToday(normal))).not.toContain('reorder');
    });

    it('filtra siempre por el propio usuario', async () => {
      await service.getToday(normal);
      expect(prisma.delivery.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ customerUserId: 'n1' }),
        })
      );
      expect(prisma.ride.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ passengerId: 'n1' }),
        })
      );
    });

    it('sin correo verificado no cuenta pedidos (se enlazan por correo)', async () => {
      prisma.user.findUnique.mockResolvedValue({
        email: 'ana@correo.com',
        emailVerified: false,
      });
      const items = await service.getToday(normal);
      expect(keys(items)).not.toContain('orders');
      expect(prisma.order.count).not.toHaveBeenCalled();
    });

    it('sin nada en marcha devuelve una lista vacía, no ceros', async () => {
      prisma.order.count.mockResolvedValue(0);
      prisma.delivery.findMany.mockResolvedValue([]);
      prisma.ride.findMany.mockResolvedValue([]);
      prisma.serviceRequest.count.mockResolvedValue(0);
      prisma.serviceRequest.findFirst.mockResolvedValue(null);
      expect(await service.getToday(normal)).toEqual([]);
    });
  });
});
