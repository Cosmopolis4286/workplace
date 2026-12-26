import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PreorderLotsService } from '../../domains/commerce-core/preorder-lots/preorder-lots.service';

const FUTURE = (days: number) => new Date(Date.now() + days * 86_400_000);

describe('PreorderLotsService (reservas sin cuenta)', () => {
  const prisma: any = {
    preorderLot: { findUnique: jest.fn() },
    preorderOrder: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    preorderOrderItem: {
      findMany: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const notifications = {
    createForUser: jest.fn().mockResolvedValue(undefined),
  };
  let service: PreorderLotsService;

  const lot = (over: any = {}) => ({
    id: 'lot-1',
    organizerId: 'org',
    title: 'Camarón',
    origin: 'Carúpano',
    pickupPoint: 'Plaza',
    description: null,
    status: 'OPEN',
    cutoffAt: FUTURE(2),
    deliveryAt: FUTURE(4),
    minKg: 400,
    maxKg: null,
    depositPct: 30,
    requiresColdChain: false,
    maxTempC: null,
    cancelReason: null,
    departedAt: null,
    arrivedAt: null,
    organizer: {
      id: 'org',
      firstName: 'Ana',
      lastName: 'Pérez',
      phone: '584140000000',
    },
    products: [
      {
        id: 'p1',
        name: 'Camarón',
        presentation: 'WHOLE',
        pricePerKg: 8,
        currencyCode: 'USD',
        minOrderKg: 2,
      },
    ],
    ...over,
  });
  const savedOrder = {
    id: 'o1',
    lotId: 'lot-1',
    buyerId: null,
    status: 'RESERVED',
    notes: null,
    depositConfirmed: false,
    createdAt: new Date(),
    guestName: 'Luis',
    items: [
      {
        id: 'i1',
        productId: 'p1',
        requestedKg: 10,
        finalKg: null,
        unitPrice: 8,
        product: {
          name: 'Camarón',
          presentation: 'WHOLE',
          currencyCode: 'USD',
        },
      },
    ],
  };
  const dto = (over: any = {}) => ({
    name: 'Luis',
    phone: '0414-123 4567',
    items: [{ productId: 'p1', kg: 10 }],
    ...over,
  });

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation((fn: any) => fn(prisma));
    notifications.createForUser.mockResolvedValue(undefined);
    prisma.preorderLot.findUnique.mockResolvedValue(lot());
    prisma.preorderOrder.findUnique.mockResolvedValue(null);
    prisma.preorderOrder.count.mockResolvedValue(0);
    prisma.preorderOrder.findMany.mockResolvedValue([]);
    prisma.preorderOrderItem.findMany.mockResolvedValue([]);
    prisma.preorderOrder.create.mockResolvedValue({ id: 'o1' });
    prisma.preorderOrder.findUniqueOrThrow.mockResolvedValue(savedOrder);
    service = new PreorderLotsService(prisma, notifications as any);
  });

  describe('getPublicLot', () => {
    it('muestra el lote sin datos de contacto del organizador', async () => {
      const r: any = await service.getPublicLot('lot-1');
      expect(r.organizerName).toBe('Ana Pérez');
      expect(JSON.stringify(r)).not.toContain('584140000000');
      expect(r).not.toHaveProperty('organizer');
      expect(r.open).toBe(true);
    });
    it('un lote que no está abierto no se ve', async () => {
      prisma.preorderLot.findUnique.mockResolvedValue(
        lot({ status: 'CANCELLED' })
      );
      await expect(service.getPublicLot('lot-1')).rejects.toThrow(
        NotFoundException
      );
      prisma.preorderLot.findUnique.mockResolvedValue(null);
      await expect(service.getPublicLot('x')).rejects.toThrow(
        NotFoundException
      );
    });
  });

  describe('reserveAsGuest', () => {
    it('crea la reserva con teléfono normalizado, token secreto y precio congelado', async () => {
      const r = await service.reserveAsGuest('lot-1', dto() as any);
      const data = prisma.preorderOrder.create.mock.calls[0][0].data;
      expect(data).toMatchObject({
        lotId: 'lot-1',
        guestName: 'Luis',
        guestPhone: '584141234567',
      });
      expect(data).not.toHaveProperty('buyerId');
      expect(data.guestToken).toMatch(/^[A-Za-z0-9_-]{24}$/);
      expect(r.token).toBe(data.guestToken);
      expect(
        prisma.preorderOrderItem.createMany.mock.calls[0][0].data[0]
      ).toMatchObject({ unitPrice: 8, requestedKg: 10 });
      expect(r.order.total).toBe(80);
    });

    it('avisa al organizador con nombre y teléfono', async () => {
      await service.reserveAsGuest('lot-1', dto() as any);
      await new Promise((r) => setImmediate(r));
      expect(notifications.createForUser).toHaveBeenCalledWith(
        'org',
        expect.objectContaining({
          message: expect.stringContaining('584141234567'),
        }),
        { telegram: true }
      );
    });

    it('rechaza un teléfono inválido, un lote cerrado y un mínimo no cumplido', async () => {
      await expect(
        service.reserveAsGuest('lot-1', dto({ phone: '123' }) as any)
      ).rejects.toThrow(/teléfono válido/);
      prisma.preorderLot.findUnique.mockResolvedValue(
        lot({ cutoffAt: new Date(Date.now() - 1000) })
      );
      await expect(
        service.reserveAsGuest('lot-1', dto() as any)
      ).rejects.toThrow(/ya no recibe reservas/);
      prisma.preorderLot.findUnique.mockResolvedValue(lot());
      await expect(
        service.reserveAsGuest(
          'lot-1',
          dto({ items: [{ productId: 'p1', kg: 1 }] }) as any
        )
      ).rejects.toThrow(/mínimo/);
      expect(prisma.preorderOrder.create).not.toHaveBeenCalled();
    });

    it('el mismo teléfono no puede pisar una reserva activa ni reservar dos veces', async () => {
      prisma.preorderOrder.findUnique.mockResolvedValue({
        id: 'o9',
        status: 'RESERVED',
      });
      await expect(
        service.reserveAsGuest('lot-1', dto() as any)
      ).rejects.toThrow(ConflictException);
      expect(prisma.preorderOrder.update).not.toHaveBeenCalled();
      expect(prisma.preorderOrder.create).not.toHaveBeenCalled();
    });

    it('si la anterior se canceló, reserva de nuevo con un token nuevo', async () => {
      prisma.preorderOrder.findUnique.mockResolvedValue({
        id: 'o9',
        status: 'CANCELLED',
      });
      prisma.preorderOrder.update.mockResolvedValue({ id: 'o9' });
      await service.reserveAsGuest('lot-1', dto() as any);
      const data = prisma.preorderOrder.update.mock.calls[0][0].data;
      expect(data).toMatchObject({
        status: 'RESERVED',
        depositConfirmed: false,
      });
      expect(data.guestToken).toMatch(/^[A-Za-z0-9_-]{24}$/);
      expect(prisma.preorderOrder.create).not.toHaveBeenCalled();
    });

    it('tope de reservas por enlace en un lote', async () => {
      prisma.preorderOrder.count.mockResolvedValue(150);
      await expect(
        service.reserveAsGuest('lot-1', dto() as any)
      ).rejects.toThrow(/más reservas por enlace/);
    });

    it('respeta el cupo máximo del lote', async () => {
      prisma.preorderLot.findUnique.mockResolvedValue(lot({ maxKg: 100 }));
      prisma.preorderOrderItem.findMany.mockResolvedValue([
        { requestedKg: 95, order: { lotId: 'lot-1' } },
      ]);
      prisma.preorderOrder.findMany.mockResolvedValue([]);
      const spy = jest
        .spyOn(service as any, 'reservedKgByLot')
        .mockResolvedValue(new Map([['lot-1', 95]]));
      await expect(
        service.reserveAsGuest('lot-1', dto() as any)
      ).rejects.toThrow(BadRequestException);
      spy.mockRestore();
    });
  });

  describe('seguimiento y cancelación', () => {
    const withLot = (over: any = {}) => ({
      ...savedOrder,
      guestToken: 'tok',
      lot: lot(),
      ...over,
    });

    it('el enlace secreto muestra la reserva y el teléfono del organizador, sin ids internos', async () => {
      prisma.preorderOrder.findUnique.mockResolvedValue(withLot());
      const r: any = await service.getGuestOrder('tok');
      expect(r.order.total).toBe(80);
      expect(r.order.depositDue).toBe(24);
      expect(r.lot.organizerPhone).toBe('584140000000');
      expect(r.lot.canCancel).toBe(true);
      expect(r.lot).not.toHaveProperty('organizerId');
      expect(JSON.stringify(r)).not.toContain('"buyerId"');
    });

    it('un token que no existe da 404', async () => {
      prisma.preorderOrder.findUnique.mockResolvedValue(null);
      await expect(service.getGuestOrder('nope')).rejects.toThrow(
        NotFoundException
      );
      await expect(service.cancelGuestOrder('nope')).rejects.toThrow(
        NotFoundException
      );
    });

    it('cancela mientras el lote está abierto y avisa al organizador', async () => {
      prisma.preorderOrder.findUnique.mockResolvedValue(withLot());
      await expect(service.cancelGuestOrder('tok')).resolves.toEqual({
        cancelled: true,
      });
      expect(prisma.preorderOrder.update).toHaveBeenCalledWith({
        where: { id: 'o1' },
        data: { status: 'CANCELLED' },
      });
      await new Promise((r) => setImmediate(r));
      expect(notifications.createForUser).toHaveBeenCalledWith(
        'org',
        expect.objectContaining({ title: 'Reserva cancelada' }),
        { telegram: true }
      );
    });

    it('con el lote ya confirmado hay que hablar con el organizador', async () => {
      prisma.preorderOrder.findUnique.mockResolvedValue(
        withLot({ lot: lot({ status: 'CONFIRMED' }) })
      );
      await expect(service.cancelGuestOrder('tok')).rejects.toThrow(
        /habla con el organizador/
      );
      expect(prisma.preorderOrder.update).not.toHaveBeenCalled();
    });
  });

  it('los avisos del organizador no fallan con compradores sin cuenta', async () => {
    prisma.preorderLot.findUnique.mockResolvedValue(
      lot({ status: 'CONFIRMED' })
    );
    prisma.preorderLot.update = jest.fn().mockResolvedValue({});
    prisma.coldChainReading = { findMany: jest.fn().mockResolvedValue([]) };
    prisma.preorderOrder.findMany.mockResolvedValue([
      {
        ...savedOrder,
        id: 'o1',
        buyerId: null,
        buyer: null,
        guestPhone: '584141234567',
        claims: [],
      },
      {
        ...savedOrder,
        id: 'o2',
        buyerId: 'u2',
        buyer: { id: 'u2', firstName: 'Eva', lastName: 'R', phone: null },
        claims: [],
      },
    ]);
    const view: any = await service.depart('org', 'lot-1');
    // El organizador ve al invitado con el nombre y teléfono que dejó.
    expect(view.orders[0]).toMatchObject({
      isGuest: true,
      buyer: { id: null, firstName: 'Luis', phone: '584141234567' },
    });
    expect(view.orders[1].isGuest).toBe(false);
    await new Promise((r) => setImmediate(r));
    const targets = notifications.createForUser.mock.calls.map(
      (c: any) => c[0]
    );
    expect(targets).toEqual(['u2']);
  });
});
