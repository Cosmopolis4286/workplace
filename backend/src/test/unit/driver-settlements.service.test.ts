import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  DriverSettlementsService,
  hasCollectionMismatch,
  summarize,
} from '../../domains/operations/delivery/driver-settlements.service';

const D = (n: number | string) => new Prisma.Decimal(n);
const row = (o: Partial<any> = {}): any => ({
  id: 'd1',
  orderNumber: 'A-1',
  total: D(10),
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
  let notifications: any;
  const flush = () => new Promise((r) => setImmediate(r));

  beforeEach(() => {
    notifications = { notifyDriverSettlement: jest.fn().mockResolvedValue({}) };
    prisma = {
      driver: {
        findFirst: jest.fn().mockResolvedValue({ id: 'drv-1' }),
        findUnique: jest.fn().mockResolvedValue({ userId: 'u-drv' }),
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
      notifications
    );
  });

  const input = (o: Partial<any> = {}) => ({
    driverId: 'drv-1',
    cashReceived: 15,
    expectedCash: 15,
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
    expect(notifications.notifyDriverSettlement).toHaveBeenCalledWith(
      'u-drv',
      expect.objectContaining({ difference: '0.00' })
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
    expect(notifications.notifyDriverSettlement).toHaveBeenCalledWith(
      'u-drv',
      expect.objectContaining({ difference: '-3.00' })
    );
  });

  it('si lo esperado cambió desde que el comercio lo vio, no registra', async () => {
    await expect(
      service.create('u1', input({ expectedCash: 20 }))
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
      { ...row({ id: 'a' }), driverId: 'drv-1', driver: { name: 'Juan' } },
      {
        ...row({ id: 'b', amountCollected: D(7) }),
        driverId: 'drv-1',
        driver: { name: 'Juan' },
      },
      { ...row({ id: 'c' }), driverId: 'drv-2', driver: { name: 'Luis' } },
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
      deliveriesCount: 2,
      cashCount: 2,
    });
    prisma.driver.findUnique.mockResolvedValue(null);
    expect(await service.driverSummary('x')).toEqual({
      cashPending: '0.00',
      deliveriesCount: 0,
      cashCount: 0,
    });
  });
});
