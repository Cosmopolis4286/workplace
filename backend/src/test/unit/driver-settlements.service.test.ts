import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  DriverSettlementsService,
  driverShare,
  hasCollectionMismatch,
  summarize,
} from '../../domains/operations/delivery/driver-settlements.service';

const D = (n: number | string) => new Prisma.Decimal(n);
const row = (o: Partial<any> = {}): any => ({
  id: 'd1',
  orderNumber: 'A-1',
  total: D(10),
  deliveryFee: D(0),
  amountCollected: D(10),
  collectedMethod: 'CASH',
  deliveredAt: new Date('2026-12-26T15:00:00Z'),
  ...o,
});

describe('rendición del repartidor — cálculo', () => {
  it('solo el efectivo cuenta como por rendir; transferencia y prepagado van aparte', () => {
    const s = summarize([
      row({ id: 'a', amountCollected: D(10) }),
      row({ id: 'b', amountCollected: D('5.50'), total: D('5.50') }),
      row({
        id: 'c',
        collectedMethod: 'TRANSFER',
        amountCollected: D(8),
        total: D(8),
      }),
      row({
        id: 'd',
        collectedMethod: 'PREPAID',
        amountCollected: D(0),
        total: D(20),
      }),
    ]);
    expect(s.cashExpected.toString()).toBe('15.5');
    expect(s.cashCount).toBe(2);
    expect(s.transferTotal.toString()).toBe('8');
    expect(s.prepaidCount).toBe(1);
    expect(s.deliveriesCount).toBe(4);
    expect(s.mismatchCount).toBe(0);
  });

  it('marca lo que no cuadra: cobró distinto del total, o la cerró el comercio sin cobro declarado', () => {
    expect(hasCollectionMismatch(row({ amountCollected: D(8) }))).toBe(true);
    expect(hasCollectionMismatch(row())).toBe(false);
    expect(
      hasCollectionMismatch(
        row({ collectedMethod: null, amountCollected: null })
      )
    ).toBe(true);
    expect(
      hasCollectionMismatch(
        row({ collectedMethod: 'PREPAID', amountCollected: D(0) })
      )
    ).toBe(false);
    const s = summarize([
      row({ collectedMethod: null, amountCollected: null }),
    ]);
    expect(s.undeclaredCount).toBe(1);
    expect(s.cashExpected.toString()).toBe('0');
  });
});

describe('DriverSettlementsService', () => {
  let service: DriverSettlementsService;
  let prisma: any;
  let deliveries: any;
  const flush = () => new Promise((r) => setImmediate(r));

  beforeEach(() => {
    deliveries = {
      notifyDriverSettlement: jest.fn().mockResolvedValue(undefined),
    };
    prisma = {
      driver: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'drv-1', feeSharePercent: 100 }),
        findUnique: jest.fn().mockResolvedValue({
          userId: 'u-drv',
          id: 'drv-1',
          feeSharePercent: 100,
        }),
      },
      commerce: {
        findUnique: jest.fn().mockResolvedValue({ name: 'Panadería' }),
      },
      delivery: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            row({ id: 'a', amountCollected: D(10) }),
            row({ id: 'b', amountCollected: D(5), total: D(5) }),
          ]),
        updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      driverSettlement: {
        create: jest
          .fn()
          .mockImplementation(({ data }: any) =>
            Promise.resolve({ id: 's1', ...data })
          ),
        findMany: jest.fn().mockResolvedValue([]),
      },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    };
    service = new DriverSettlementsService(
      prisma,
      { resolve: jest.fn().mockResolvedValue('commerce-1') } as any,
      deliveries
    );
  });

  const input = (o: Partial<any> = {}) => ({
    driverId: 'drv-1',
    cashReceived: 15,
    expectedNet: 15,
    ...o,
  });

  it('cierra las entregas y guarda lo esperado, lo recibido y la diferencia', async () => {
    const s = await service.create('u1', input());
    expect(s.cashExpected.toString()).toBe('15');
    expect(s.difference.toString()).toBe('0');
    expect(s.deliveriesCount).toBe(2);
    expect(prisma.delivery.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['a', 'b'] }, settlementId: null },
      data: { settlementId: 's1' },
    });
    await flush();
    expect(deliveries.notifyDriverSettlement).toHaveBeenCalledWith(
      expect.objectContaining({ driverId: 'drv-1', commerceId: 'commerce-1' })
    );
  });

  it('con diferencia exige motivo; con motivo la registra (faltante en negativo)', async () => {
    await expect(
      service.create('u1', input({ cashReceived: 12 }))
    ).rejects.toThrow('explica el motivo');
    expect(prisma.driverSettlement.create).not.toHaveBeenCalled();
    const s = await service.create(
      'u1',
      input({ cashReceived: 12, note: 'Dio vuelto de más' })
    );
    expect(s.difference.toString()).toBe('-3');
    await flush();
    const sent = deliveries.notifyDriverSettlement.mock.calls[0][0];
    expect(sent.difference.toString()).toBe('-3');
  });

  it('si lo esperado cambió desde que el comercio lo vio, no registra', async () => {
    await expect(
      service.create('u1', input({ expectedNet: 20 }))
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.driverSettlement.create).not.toHaveBeenCalled();
  });

  it('si otra rendición cerró alguna entrega a la vez, falla y no deja nada a medias', async () => {
    prisma.delivery.updateMany.mockResolvedValue({ count: 1 });
    await expect(service.create('u1', input())).rejects.toBeInstanceOf(
      ConflictException
    );
  });

  it('sin entregas por rendir, o con un repartidor de otro comercio, se rechaza', async () => {
    prisma.delivery.findMany.mockResolvedValue([]);
    await expect(service.create('u1', input())).rejects.toBeInstanceOf(
      BadRequestException
    );
    prisma.driver.findFirst.mockResolvedValue(null);
    await expect(service.create('u1', input())).rejects.toThrow(
      'no encontrado'
    );
  });

  it('el pendiente se agrupa por repartidor, solo de entregas ya hechas y sin rendir', async () => {
    prisma.delivery.findMany.mockResolvedValue([
      {
        ...row({ id: 'a' }),
        driverId: 'drv-1',
        driver: { name: 'Juan', feeSharePercent: 100 },
      },
      {
        ...row({ id: 'b', amountCollected: D(7) }),
        driverId: 'drv-1',
        driver: { name: 'Juan', feeSharePercent: 100 },
      },
      {
        ...row({ id: 'c' }),
        driverId: 'drv-2',
        driver: { name: 'Luis', feeSharePercent: 100 },
      },
    ]);
    const res = await service.pending('u1');
    const where = prisma.delivery.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({
      commerceId: 'commerce-1',
      status: 'DELIVERED',
      settlementId: null,
    });
    expect(res).toHaveLength(2);
    expect(res[0]).toMatchObject({ driverName: 'Juan', cashCount: 2 });
    expect(res[0].cashExpected.toString()).toBe('17');
    expect(res[0].deliveries.find((d: any) => d.id === 'b').mismatch).toBe(
      true
    );
  });

  it('el repartidor ve cuánto efectivo lleva sin rendir; sin cuenta de repartidor, cero', async () => {
    const res = await service.driverSummary('u-drv');
    expect(res).toEqual({
      cashPending: '15.00',
      earnings: '0.00',
      netPending: '15.00',
      deliveriesCount: 2,
      cashCount: 2,
    });
    prisma.driver.findUnique.mockResolvedValue(null);
    expect(await service.driverSummary('x')).toEqual({
      cashPending: '0.00',
      earnings: '0.00',
      netPending: '0.00',
      deliveriesCount: 0,
      cashCount: 0,
    });
  });
});

describe('el envío es del repartidor (porcentaje)', () => {
  const withFee = (o: Partial<any> = {}) =>
    row({ total: D(12), deliveryFee: D(2), amountCollected: D(12), ...o });

  it('se queda con el porcentaje del envío de cada entrega, redondeado a céntimos', () => {
    expect(driverShare(D(2), 100).toString()).toBe('2');
    expect(driverShare(D(2), 50).toString()).toBe('1');
    expect(driverShare(D('2.50'), 70).toString()).toBe('1.75');
    expect(driverShare(D('0.99'), 33).toString()).toBe('0.33');
    expect(driverShare(D(5), 0).toString()).toBe('0');
  });

  it('efectivo cobrado menos su ganancia = lo que debe entregar', () => {
    const s = summarize([withFee({ id: 'a' }), withFee({ id: 'b' })], 100);
    expect(s.cashExpected.toString()).toBe('24');
    expect(s.driverEarnings.toString()).toBe('4');
    expect(s.netExpected.toString()).toBe('20');
    const half = summarize([withFee({ id: 'a' }), withFee({ id: 'b' })], 50);
    expect(half.driverEarnings.toString()).toBe('2');
    expect(half.netExpected.toString()).toBe('22');
  });

  it('gana el envío aunque el cliente pagara por transferencia: el comercio se lo debe', () => {
    const s = summarize(
      [
        withFee({ id: 'a', collectedMethod: 'TRANSFER' }),
        withFee({ id: 'b', collectedMethod: 'PREPAID', amountCollected: D(0) }),
      ],
      100
    );
    expect(s.cashExpected.toString()).toBe('0');
    expect(s.driverEarnings.toString()).toBe('4');
    expect(s.netExpected.toString()).toBe('-4');
  });
});

describe('rendición con porcentaje (servicio)', () => {
  let service: DriverSettlementsService;
  let prisma: any;
  const base = (o: Partial<any> = {}) => ({
    id: 'a',
    orderNumber: 'A-1',
    total: D(12),
    deliveryFee: D(2),
    amountCollected: D(12),
    collectedMethod: 'CASH',
    deliveredAt: new Date(),
    ...o,
  });

  beforeEach(() => {
    prisma = {
      driver: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'drv-1', feeSharePercent: 50 }),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      commerce: { findUnique: jest.fn() },
      delivery: {
        findMany: jest
          .fn()
          .mockResolvedValue([base({ id: 'a' }), base({ id: 'b' })]),
        updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      driverSettlement: {
        create: jest
          .fn()
          .mockImplementation(({ data }: any) =>
            Promise.resolve({ id: 's1', ...data })
          ),
      },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    };
    service = new DriverSettlementsService(
      prisma,
      { resolve: jest.fn().mockResolvedValue('commerce-1') } as any,
      { notifyDriverSettlement: jest.fn().mockResolvedValue(undefined) } as any
    );
  });

  it('guarda ganancia, % usado y neto esperado (24 cobrado − 2 de ganancia = 22)', async () => {
    const s = await service.create('u1', {
      driverId: 'drv-1',
      cashReceived: 22,
      expectedNet: 22,
    });
    expect(s.cashExpected.toString()).toBe('24');
    expect(s.driverEarnings.toString()).toBe('2');
    expect(s.feeSharePercent).toBe(50);
    expect(s.netExpected.toString()).toBe('22');
    expect(s.difference.toString()).toBe('0');
  });

  it('si el comercio le debe al repartidor, el pago va en negativo y el signo contrario se rechaza', async () => {
    prisma.delivery.findMany.mockResolvedValue([
      base({ id: 'a', collectedMethod: 'TRANSFER' }),
    ]);
    prisma.driver.findFirst.mockResolvedValue({
      id: 'drv-1',
      feeSharePercent: 100,
    });
    prisma.delivery.updateMany.mockResolvedValue({ count: 1 });
    await expect(
      service.create('u1', {
        driverId: 'drv-1',
        cashReceived: 2,
        expectedNet: -2,
      })
    ).rejects.toThrow('monto negativo');
    const s = await service.create('u1', {
      driverId: 'drv-1',
      cashReceived: -2,
      expectedNet: -2,
    });
    expect(s.netExpected.toString()).toBe('-2');
    expect(s.cashReceived.toString()).toBe('-2');
  });

  it('el esperado que se revisó es el neto: con el viejo (bruto) se rechaza', async () => {
    await expect(
      service.create('u1', {
        driverId: 'drv-1',
        cashReceived: 24,
        expectedNet: 24,
      })
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('la pantalla del repartidor muestra efectivo, ganancia y neto', async () => {
    prisma.driver.findUnique.mockResolvedValue({
      id: 'drv-1',
      feeSharePercent: 100,
    });
    const res = await service.driverSummary('u-drv');
    expect(res).toMatchObject({
      cashPending: '24.00',
      earnings: '4.00',
      netPending: '20.00',
    });
  });
});
