import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PreorderLotsService } from '../../domains/commerce-core/preorder-lots/preorder-lots.service';

const FUTURE = (days: number) => new Date(Date.now() + days * 86_400_000);

describe('PreorderLotsService', () => {
  const prisma: any = {
    preorderLot: {
      count: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    preorderOrder: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    preorderOrderItem: {
      findMany: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
      update: jest.fn(),
    },
    coldChainReading: {
      count: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
    },
    preorderClaim: {
      count: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    $transaction: jest.fn((arg: any) =>
      typeof arg === 'function' ? arg(prisma) : Promise.all(arg)
    ),
  };
  const notifications = {
    createForUser: jest.fn().mockResolvedValue(undefined),
  };
  let service: PreorderLotsService;

  const baseDto = () => ({
    title: 'Camarón de Carúpano',
    origin: 'Carúpano',
    cutoffAt: FUTURE(3).toISOString(),
    deliveryAt: FUTURE(5).toISOString(),
    minKg: 400,
    products: [{ name: 'Camarón', pricePerKg: 8 }],
  });

  const lot = (over: any = {}) => ({
    id: 'lot-1',
    organizerId: 'org',
    title: 'Camarón',
    origin: 'Carúpano',
    pickupPoint: null,
    status: 'OPEN',
    cutoffAt: FUTURE(2),
    minKg: 400,
    maxKg: null,
    depositPct: 30,
    requiresColdChain: true,
    maxTempC: 4,
    products: [{ id: 'p1', name: 'Camarón', pricePerKg: 8, minOrderKg: 2 }],
    ...over,
  });

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation((arg: any) =>
      typeof arg === 'function' ? arg(prisma) : Promise.all(arg)
    );
    notifications.createForUser.mockResolvedValue(undefined);
    prisma.coldChainReading.findMany.mockResolvedValue([]);
    prisma.preorderOrderItem.findMany.mockResolvedValue([]);
    prisma.preorderOrder.findMany.mockResolvedValue([]);
    service = new PreorderLotsService(prisma, notifications as any);
  });

  describe('createLot', () => {
    beforeEach(() => {
      prisma.preorderLot.count.mockResolvedValue(0);
      prisma.preorderLot.create.mockResolvedValue({
        ...lot(),
        organizer: { id: 'org' },
        minKg: 400,
        products: [],
      });
    });

    it('crea el lote con valores por defecto', async () => {
      await service.createLot('org', baseDto() as any);
      const data = prisma.preorderLot.create.mock.calls[0][0].data;
      expect(data.depositPct).toBe(0);
      expect(data.requiresColdChain).toBe(false);
      expect(data.maxTempC).toBeNull();
      expect(data.products.create[0]).toMatchObject({
        currencyCode: 'USD',
        minOrderKg: 1,
      });
    });

    it('rechaza corte pasado, entrega antes del corte y máximo menor al mínimo', async () => {
      await expect(
        service.createLot('org', {
          ...baseDto(),
          cutoffAt: new Date(Date.now() - 1000).toISOString(),
        } as any)
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.createLot('org', {
          ...baseDto(),
          deliveryAt: FUTURE(1).toISOString(),
        } as any)
      ).rejects.toThrow('después de la fecha de corte');
      await expect(
        service.createLot('org', { ...baseDto(), maxKg: 100 } as any)
      ).rejects.toThrow('máximo');
    });

    it('con cadena de frío exige la temperatura máxima', async () => {
      await expect(
        service.createLot('org', {
          ...baseDto(),
          requiresColdChain: true,
        } as any)
      ).rejects.toThrow('temperatura máxima');
    });

    it('limita los lotes abiertos por organizador y los productos repetidos', async () => {
      prisma.preorderLot.count.mockResolvedValue(5);
      await expect(service.createLot('org', baseDto() as any)).rejects.toThrow(
        'Máximo 5'
      );
      prisma.preorderLot.count.mockResolvedValue(0);
      const dto = {
        ...baseDto(),
        products: [
          { name: 'Camarón', pricePerKg: 8 },
          { name: ' camarón ', pricePerKg: 9 },
        ],
      };
      await expect(service.createLot('org', dto as any)).rejects.toThrow(
        'repetidos'
      );
    });
  });

  describe('reserve', () => {
    beforeEach(() => {
      prisma.preorderLot.findUnique.mockResolvedValue(lot());
      prisma.preorderOrder.upsert.mockResolvedValue({ id: 'o1' });
      prisma.preorderOrder.findUniqueOrThrow.mockResolvedValue({
        id: 'o1',
        lotId: 'lot-1',
        buyerId: 'b1',
        status: 'RESERVED',
        notes: null,
        depositConfirmed: false,
        createdAt: new Date(),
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
      });
    });

    it('reserva congelando el precio y calcula total y adelanto', async () => {
      const order = await service.reserve('b1', 'lot-1', {
        items: [{ productId: 'p1', kg: 10 }],
      });
      expect(
        prisma.preorderOrderItem.createMany.mock.calls[0][0].data[0]
      ).toMatchObject({
        productId: 'p1',
        requestedKg: 10,
        unitPrice: 8,
      });
      expect(order.total).toBe(80);
      expect(order.depositDue).toBe(24);
    });

    it('no deja reservar al organizador, fuera de plazo ni de otro lote', async () => {
      await expect(
        service.reserve('org', 'lot-1', {
          items: [{ productId: 'p1', kg: 10 }],
        })
      ).rejects.toThrow(ForbiddenException);
      prisma.preorderLot.findUnique.mockResolvedValue(
        lot({ cutoffAt: new Date(Date.now() - 1000) })
      );
      await expect(
        service.reserve('b1', 'lot-1', { items: [{ productId: 'p1', kg: 10 }] })
      ).rejects.toThrow('ya no recibe');
      prisma.preorderLot.findUnique.mockResolvedValue(
        lot({ status: 'CONFIRMED' })
      );
      await expect(
        service.reserve('b1', 'lot-1', { items: [{ productId: 'p1', kg: 10 }] })
      ).rejects.toThrow(BadRequestException);
      prisma.preorderLot.findUnique.mockResolvedValue(lot());
      await expect(
        service.reserve('b1', 'lot-1', {
          items: [{ productId: 'zzz', kg: 10 }],
        })
      ).rejects.toThrow('no es de este lote');
    });

    it('respeta el pedido mínimo por producto y no repite productos', async () => {
      await expect(
        service.reserve('b1', 'lot-1', { items: [{ productId: 'p1', kg: 1 }] })
      ).rejects.toThrow('mínimo');
      await expect(
        service.reserve('b1', 'lot-1', {
          items: [
            { productId: 'p1', kg: 5 },
            { productId: 'p1', kg: 5 },
          ],
        })
      ).rejects.toThrow('repetidos');
    });

    it('respeta el cupo máximo sin contar mi pedido anterior', async () => {
      prisma.preorderLot.findUnique.mockResolvedValue(lot({ maxKg: 100 }));
      prisma.preorderOrderItem.findMany.mockResolvedValue([
        { requestedKg: 95, order: { lotId: 'lot-1' } },
      ]);
      prisma.preorderOrder.findUnique.mockResolvedValue(null);
      await expect(
        service.reserve('b1', 'lot-1', { items: [{ productId: 'p1', kg: 10 }] })
      ).rejects.toThrow('cupo');
      // Si 20 de esos 95 ya eran míos, cambiar a 10 sí cabe.
      prisma.preorderOrder.findUnique.mockResolvedValue({
        status: 'RESERVED',
        items: [{ requestedKg: 20 }],
      });
      await expect(
        service.reserve('b1', 'lot-1', { items: [{ productId: 'p1', kg: 10 }] })
      ).resolves.toBeDefined();
    });
  });

  describe('cambios de estado del organizador', () => {
    it('solo el dueño gestiona el lote', async () => {
      prisma.preorderLot.findUnique.mockResolvedValue(lot());
      await expect(service.confirmLot('otro', 'lot-1')).rejects.toThrow(
        ForbiddenException
      );
      prisma.preorderLot.findUnique.mockResolvedValue(null);
      await expect(service.confirmLot('org', 'x')).rejects.toThrow(
        NotFoundException
      );
    });

    it('no confirma si faltan kilos', async () => {
      prisma.preorderLot.findUnique.mockResolvedValue(lot());
      prisma.preorderOrderItem.findMany.mockResolvedValue([
        { requestedKg: 100, order: { lotId: 'lot-1' } },
      ]);
      await expect(service.confirmLot('org', 'lot-1')).rejects.toThrow(
        'Faltan kilos'
      );
      expect(prisma.preorderLot.update).not.toHaveBeenCalled();
    });

    it('no salta etapas: de OPEN no se puede marcar en camino', async () => {
      prisma.preorderLot.findUnique.mockResolvedValue(lot());
      await expect(service.depart('org', 'lot-1')).rejects.toThrow(
        'no puede pasar'
      );
    });

    it('con cadena de frío no marca llegada sin lectura de llegada', async () => {
      prisma.preorderLot.findUnique.mockResolvedValue(
        lot({ status: 'IN_TRANSIT' })
      );
      prisma.coldChainReading.count.mockResolvedValue(0);
      await expect(service.arrive('org', 'lot-1')).rejects.toThrow(
        'temperatura de llegada'
      );
      prisma.coldChainReading.count.mockResolvedValue(1);
      prisma.preorderLot.findUnique
        .mockResolvedValueOnce(lot({ status: 'IN_TRANSIT' }))
        .mockResolvedValue({
          ...lot({ status: 'ARRIVED' }),
          organizer: {},
          products: [],
        });
      await service.arrive('org', 'lot-1');
      expect(prisma.preorderLot.update.mock.calls[0][0].data.status).toBe(
        'ARRIVED'
      );
    });

    it('cancelar el lote cancela los pedidos y avisa a cada comprador', async () => {
      prisma.preorderLot.findUnique.mockResolvedValue(lot());
      prisma.preorderOrder.findMany.mockResolvedValue([
        { id: 'o1', buyerId: 'b1' },
        { id: 'o2', buyerId: 'b2' },
      ]);
      await service
        .cancelLot('org', 'lot-1', ' se dañó el viaje ')
        .catch(() => undefined);
      expect(prisma.preorderLot.update.mock.calls[0][0].data).toMatchObject({
        status: 'CANCELLED',
        cancelReason: 'se dañó el viaje',
      });
      expect(prisma.preorderOrder.updateMany.mock.calls[0][0].data.status).toBe(
        'CANCELLED'
      );
      await new Promise((r) => setImmediate(r));
      expect(notifications.createForUser).toHaveBeenCalledTimes(2);
    });

    it('entregar completa los kilos finales que no se ajustaron', async () => {
      prisma.preorderLot.findUnique.mockResolvedValue(
        lot({ status: 'ARRIVED' })
      );
      prisma.preorderOrder.findMany.mockResolvedValue([
        {
          items: [
            { id: 'i1', finalKg: null, requestedKg: 10 },
            { id: 'i2', finalKg: 4, requestedKg: 5 },
          ],
        },
      ]);
      await service.deliver('org', 'lot-1').catch(() => undefined);
      expect(prisma.preorderOrderItem.update).toHaveBeenCalledTimes(1);
      expect(prisma.preorderOrderItem.update.mock.calls[0][0]).toMatchObject({
        where: { id: 'i1' },
        data: { finalKg: 10 },
      });
    });
  });

  describe('cadena de frío y reclamos', () => {
    it('marca la lectura fuera de rango y avisa a los compradores', async () => {
      prisma.preorderLot.findUnique.mockResolvedValue(
        lot({ status: 'IN_TRANSIT' })
      );
      prisma.coldChainReading.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ ...data, id: 'r1' })
      );
      prisma.preorderOrder.findMany.mockResolvedValue([
        { id: 'o1', buyerId: 'b1' },
      ]);
      const ok = await service.addReading('org', 'lot-1', {
        stage: 'TRANSIT',
        tempC: 3.5,
      } as any);
      expect(ok.outOfRange).toBe(false);
      const bad = await service.addReading('org', 'lot-1', {
        stage: 'TRANSIT',
        tempC: 6,
      } as any);
      expect(bad.outOfRange).toBe(true);
      await new Promise((r) => setImmediate(r));
      expect(notifications.createForUser).toHaveBeenCalledTimes(1);
    });

    it('rechaza lecturas en lote sin frío o todavía abierto', async () => {
      prisma.preorderLot.findUnique.mockResolvedValue(
        lot({ requiresColdChain: false, status: 'IN_TRANSIT' })
      );
      await expect(
        service.addReading('org', 'lot-1', {
          stage: 'TRANSIT',
          tempC: 3,
        } as any)
      ).rejects.toThrow('no lleva cadena de frío');
      prisma.preorderLot.findUnique.mockResolvedValue(lot());
      await expect(
        service.addReading('org', 'lot-1', { stage: 'ORIGIN', tempC: 3 } as any)
      ).rejects.toThrow('confirmado');
    });

    it('el reclamo solo es del comprador del pedido y cuando el lote llegó', async () => {
      prisma.preorderOrder.findUnique.mockResolvedValue({
        buyerId: 'b1',
        status: 'DELIVERED',
        lot: lot({ status: 'IN_TRANSIT' }),
      });
      const dto = {
        reason: 'TEMPERATURE',
        description: 'Llegó caliente',
      } as any;
      await expect(service.createClaim('otro', 'o1', dto)).rejects.toThrow(
        NotFoundException
      );
      await expect(service.createClaim('b1', 'o1', dto)).rejects.toThrow(
        'ya llegó'
      );
      prisma.preorderOrder.findUnique.mockResolvedValue({
        buyerId: 'b1',
        status: 'DELIVERED',
        lot: lot({ status: 'ARRIVED' }),
      });
      prisma.preorderClaim.count.mockResolvedValue(0);
      prisma.preorderClaim.create.mockResolvedValue({ id: 'c1' });
      await expect(service.createClaim('b1', 'o1', dto)).resolves.toEqual({
        id: 'c1',
      });
    });

    it('solo el organizador resuelve el reclamo, una sola vez', async () => {
      const claim = (over: any = {}) => ({
        id: 'c1',
        buyerId: 'b1',
        status: 'OPEN',
        order: { lot: lot() },
        ...over,
      });
      prisma.preorderClaim.findUnique.mockResolvedValue(claim());
      await expect(
        service.resolveClaim('otro', 'c1', { accepted: true, resolution: 'ok' })
      ).rejects.toThrow(ForbiddenException);
      prisma.preorderClaim.update.mockResolvedValue({ id: 'c1' });
      await service.resolveClaim('org', 'c1', {
        accepted: false,
        resolution: ' sin evidencia ',
      });
      expect(prisma.preorderClaim.update.mock.calls[0][0].data).toMatchObject({
        status: 'REJECTED',
        resolution: 'sin evidencia',
      });
      prisma.preorderClaim.findUnique.mockResolvedValue(
        claim({ status: 'RESOLVED' })
      );
      await expect(
        service.resolveClaim('org', 'c1', { accepted: true, resolution: 'ok' })
      ).rejects.toThrow('ya fue resuelto');
    });
  });

  describe('closeDueLots (fecha de corte)', () => {
    it('confirma el que juntó el mínimo y cancela el que no', async () => {
      prisma.preorderLot.findMany.mockResolvedValue([
        { id: 'A', title: 'A', minKg: 400 },
        { id: 'B', title: 'B', minKg: 400 },
      ]);
      prisma.preorderOrderItem.findMany.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where.order.lotId.in[0] === 'A'
            ? [{ requestedKg: 450, order: { lotId: 'A' } }]
            : [{ requestedKg: 120, order: { lotId: 'B' } }]
        )
      );
      const r = await service.closeDueLots();
      expect(r).toEqual({ confirmed: 1, cancelled: 1 });
      const statuses = prisma.preorderLot.update.mock.calls.map((c: any) => [
        c[0].where.id,
        c[0].data.status,
      ]);
      expect(statuses).toEqual([
        ['A', 'CONFIRMED'],
        ['B', 'CANCELLED'],
      ]);
    });
  });
});

describe('PreorderLotsService.listMyOrders', () => {
  it('incluye los reclamos del comprador en cada pedido', async () => {
    const prisma: any = {
      preorderOrder: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'o1',
            lotId: 'l1',
            buyerId: 'b1',
            status: 'DELIVERED',
            notes: null,
            depositConfirmed: false,
            createdAt: new Date(),
            items: [],
            claims: [{ id: 'c1', reason: 'TEMPERATURE', status: 'OPEN' }],
            lot: {
              id: 'l1',
              title: 'L',
              description: null,
              origin: 'X',
              pickupPoint: null,
              cutoffAt: new Date(),
              deliveryAt: new Date(),
              minKg: 10,
              maxKg: null,
              depositPct: 0,
              requiresColdChain: false,
              maxTempC: null,
              status: 'ARRIVED',
              cancelReason: null,
              departedAt: null,
              arrivedAt: null,
              organizer: { id: 'org' },
              products: [],
            },
          },
        ]),
      },
    };
    const service = new PreorderLotsService(prisma, {
      createForUser: jest.fn(),
    } as any);
    const res = await service.listMyOrders('b1');
    expect(res.data[0].claims).toEqual([
      { id: 'c1', reason: 'TEMPERATURE', status: 'OPEN' },
    ]);
    expect(prisma.preorderOrder.findMany.mock.calls[0][0].where).toEqual({
      buyerId: 'b1',
    });
  });
});
