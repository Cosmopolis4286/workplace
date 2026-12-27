import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PlatformDeliveryService } from '../../domains/commerce-core/catalog/platform-delivery.service';
import {
  driverPayFor,
  parseZones,
  rideNotes,
} from '../../domains/commerce-core/catalog/platform-delivery.util';
import {
  CatalogService,
  deliveryOffer,
} from '../../domains/commerce-core/catalog/catalog.service';

const zones = [
  { name: 'El Triunfo', fee: 1.5 },
  { name: 'Sierra Imataca', fee: 3 },
];

describe('platform-delivery.util', () => {
  it('ignora zonas mal formadas', () => {
    expect(parseZones([{ name: 'A', fee: 1 }, null, { name: 'B' }, 5])).toEqual(
      [{ name: 'A', fee: 1 }]
    );
    expect(parseZones(undefined)).toEqual([]);
  });

  it('el repartidor cobra la tarifa de la zona, sin importar mayúsculas', () => {
    expect(driverPayFor(zones, ' el triunfo ')).toBe(1.5);
    expect(driverPayFor(zones, 'Sierra Imataca')).toBe(3);
  });

  it('sin zona o con tarifa 0 no hay a quién pagarle', () => {
    expect(() => driverPayFor(zones, null)).toThrow(BadRequestException);
    expect(() => driverPayFor(zones, 'Otra')).toThrow(BadRequestException);
    expect(() => driverPayFor([{ name: 'X', fee: 0 }], 'X')).toThrow(
      BadRequestException
    );
  });

  it('las notas dicen qué gana el repartidor y que no cobra al cliente', () => {
    const note = rideNotes({ orderCode: 'AB12CD', items: 2, driverPay: 3 });
    expect(note).toContain('Ganas 3.00');
    expect(note).toContain('No cobres nada al cliente');
  });
});

describe('deliveryOffer (tarjetas de la red de comida)', () => {
  const base = {
    pickupEnabled: true,
    avgPrepTime: 20,
    avgDeliveryTime: 30,
  };
  it('reparto de la plataforma, propio o solo retiro', () => {
    expect(
      deliveryOffer({ ...base, platformDelivery: true, deliveryZones: zones })
    ).toMatchObject({ mode: 'PLATFORM', fromFee: 1.5, pickup: true });
    expect(
      deliveryOffer({ ...base, platformDelivery: false, deliveryZones: zones })
    ).toMatchObject({ mode: 'OWN', fromFee: 1.5 });
    expect(
      deliveryOffer({ ...base, platformDelivery: false, deliveryZones: [] })
    ).toMatchObject({ mode: 'NONE', fromFee: null });
    expect(deliveryOffer(null).mode).toBe('NONE');
  });
});

describe('PlatformDeliveryService', () => {
  const order = {
    id: 'abcdef12-0000-0000-0000-000000000000',
    commerceId: 'c1',
    status: 'SEEN',
    deliveryType: 'HOME_DELIVERY',
    address: 'Calle 3, casa 4',
    city: 'El Triunfo',
    buyerName: 'Ana',
    buyerPhone: '0414',
    commerceName: 'Pollos Rosa',
    deliveryZone: 'El Triunfo',
    deliveryFee: 1.5,
    deliveryRideId: null as string | null,
  };
  const commerce = {
    name: 'Pollos Rosa',
    address: 'Av. Principal',
    latitude: 8.1,
    longitude: -62.5,
    userId: 'u-owner',
    settings: { platformDelivery: true, deliveryZones: zones },
  };

  function build(over: { order?: object; commerce?: object | null } = {}) {
    const prisma: any = {
      catalogOrder: {
        findUnique: jest.fn().mockResolvedValue({ ...order, ...over.order }),
        update: jest.fn().mockResolvedValue({}),
      },
      catalogOrderItem: { count: jest.fn().mockResolvedValue(2) },
      commerce: {
        findUnique: jest
          .fn()
          .mockResolvedValue(
            over.commerce === null ? null : { ...commerce, ...over.commerce }
          ),
      },
      ride: {
        create: jest.fn().mockResolvedValue({ id: 'ride-1' }),
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'ride-1',
            status: 'PENDING',
            driver: null,
          },
        ]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      rideDriverProfile: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ userId: 'd1' }, { userId: 'd2' }]),
      },
    };
    const notifications: any = {
      createForUser: jest.fn().mockResolvedValue({}),
    };
    return {
      prisma,
      notifications,
      svc: new PlatformDeliveryService(prisma, notifications),
    };
  }

  it('crea un envío FREIGHT en moto con la tarifa de la zona y avisa a los repartidores', async () => {
    const { svc, prisma, notifications } = build();
    const res = await svc.requestForOrder(order.id, 'c1');
    const data = prisma.ride.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      serviceType: 'FREIGHT',
      vehicleType: 'MOTORCYCLE',
      price: 1.5,
      passengerId: 'u-owner',
      recipientName: 'Ana',
      origin: 'Av. Principal',
      destination: 'Calle 3, casa 4, El Triunfo',
    });
    expect(prisma.catalogOrder.update).toHaveBeenCalledWith({
      where: { id: order.id },
      data: { deliveryRideId: 'ride-1' },
    });
    await new Promise((r) => setImmediate(r));
    expect(notifications.createForUser).toHaveBeenCalledTimes(2);
    expect(notifications.createForUser.mock.calls[0][2]).toEqual({
      telegram: true,
    });
    expect(res.data).toMatchObject({
      status: 'PENDING',
      label: 'Buscando repartidor',
    });
  });

  it('con envío gratis para el cliente, igual paga la zona al repartidor', async () => {
    const { svc, prisma } = build({ order: { deliveryFee: 0 } });
    await svc.requestForOrder(order.id, 'c1');
    const data = prisma.ride.create.mock.calls[0][0].data;
    expect(data.price).toBe(1.5);
    expect(data.notes).toContain('Ganas 1.50');
  });

  it('rechaza pedidos de otro comercio, retiro, cancelados o sin la opción activada', async () => {
    await expect(build().svc.requestForOrder(order.id, 'otro')).rejects.toThrow(
      ForbiddenException
    );
    await expect(
      build({ order: { deliveryType: 'PICKUP' } }).svc.requestForOrder(
        order.id,
        'c1'
      )
    ).rejects.toThrow(BadRequestException);
    await expect(
      build({ order: { status: 'CANCELLED' } }).svc.requestForOrder(
        order.id,
        'c1'
      )
    ).rejects.toThrow(BadRequestException);
    await expect(
      build({
        commerce: {
          settings: { platformDelivery: false, deliveryZones: zones },
        },
      }).svc.requestForOrder(order.id, 'c1')
    ).rejects.toThrow(/Repartidores de WorkPlace/);
  });

  it('no pide un segundo repartidor mientras el anterior sigue vigente, sí tras cancelarse', async () => {
    const active = build({ order: { deliveryRideId: 'old' } });
    active.prisma.ride.findUnique.mockResolvedValue({ status: 'ACCEPTED' });
    await expect(active.svc.requestForOrder(order.id, 'c1')).rejects.toThrow(
      /Ya pediste/
    );

    const cancelled = build({ order: { deliveryRideId: 'old' } });
    cancelled.prisma.ride.findUnique
      .mockResolvedValueOnce({ status: 'CANCELLED' })
      .mockResolvedValue(null);
    await cancelled.svc.requestForOrder(order.id, 'c1');
    expect(cancelled.prisma.ride.create).toHaveBeenCalled();
  });

  it('attach agrega el estado y el repartidor a cada pedido', async () => {
    const { svc, prisma } = build();
    prisma.ride.findMany.mockResolvedValue([
      {
        id: 'r1',
        status: 'ACCEPTED',
        driver: { firstName: 'Luis', lastName: 'Gil', phone: '0412' },
      },
    ]);
    const out = await svc.attach({
      data: [
        { id: 'a', deliveryRideId: 'r1' },
        { id: 'b', deliveryRideId: null },
      ],
    });
    expect(out.data[0].platformDelivery).toMatchObject({
      label: 'Repartidor asignado',
      driverName: 'Luis Gil',
      driverPhone: '0412',
    });
    expect(out.data[1].platformDelivery).toBeNull();
  });
});

describe('cancelar un pedido con repartidor de la plataforma', () => {
  function build(rideStatus: string | null, driverId: string | null) {
    const prisma: any = {
      catalogOrder: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'o1',
          commerceId: 'c1',
          status: 'SEEN',
          escrowStatus: 'NONE',
          escrowAmount: null,
          requesterId: 'buyer',
          deliveryRideId: 'r1',
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      catalogOrderItem: { findMany: jest.fn().mockResolvedValue([]) },
      ride: {
        findUnique: jest
          .fn()
          .mockResolvedValue(
            rideStatus ? { status: rideStatus, driverId } : null
          ),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      product: {
        updateMany: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      $transaction: jest.fn().mockResolvedValue([]),
    };
    const notifications: any = {
      createForUser: jest.fn().mockResolvedValue({}),
    };
    const svc = new CatalogService(
      prisma,
      notifications,
      {} as any,
      {} as any,
      {
        cancelForCatalogOrder: jest
          .fn()
          .mockResolvedValue({ cancelled: false }),
      } as any
    );
    return { svc, prisma, notifications };
  }

  it('libera un envío pendiente sin avisar a nadie', async () => {
    const { svc, prisma, notifications } = build('PENDING', null);
    await svc.updateOrderStatus('o1', 'c1', 'CANCELLED' as any);
    expect(prisma.ride.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'r1', status: 'PENDING' } })
    );
    expect(notifications.createForUser).not.toHaveBeenCalled();
  });

  it('si un repartidor ya lo tomó, se cancela y se le avisa', async () => {
    const { svc, prisma, notifications } = build('ACCEPTED', 'drv1');
    await svc.updateOrderStatus('o1', 'c1', 'CANCELLED' as any);
    expect(prisma.ride.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'r1', status: 'ACCEPTED' } })
    );
    expect(notifications.createForUser).toHaveBeenCalledWith(
      'drv1',
      expect.objectContaining({ title: 'Envío cancelado' }),
      { telegram: true }
    );
  });

  it('no toca un envío que ya va en camino', async () => {
    const { svc, prisma } = build('IN_PROGRESS', 'drv1');
    await svc.updateOrderStatus('o1', 'c1', 'CANCELLED' as any);
    expect(prisma.ride.updateMany).not.toHaveBeenCalled();
  });
});
