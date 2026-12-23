import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CounterSalesService } from '../../domains/operations/counter-sales/counter-sales.service';
import {
  resolveSoldAt,
  fractionalLines,
  saleTotal,
  stockLines,
} from '../../domains/operations/counter-sales/counter-sale.util';

const NOW = new Date('2026-12-19T15:00:00Z');
const dto = (over: any = {}) => ({
  clientId: '11111111-1111-4111-8111-111111111111',
  items: [{ name: 'Harina', quantity: 2, unitPrice: 1.5 }],
  paymentMethod: 'CASH',
  ...over,
});

describe('saleTotal', () => {
  it('suma sin errores de punto flotante', () => {
    expect(
      saleTotal([
        { name: 'a', quantity: 3, unitPrice: 0.1 },
        { name: 'b', quantity: 1, unitPrice: 0.2 },
      ])
    ).toBe(0.5);
  });
  it('admite cantidades decimales (kilos)', () => {
    expect(saleTotal([{ name: 'queso', quantity: 0.75, unitPrice: 8 }])).toBe(
      6
    );
  });
});

describe('resolveSoldAt', () => {
  it('sin fecha usa ahora', () => {
    expect(resolveSoldAt(undefined, NOW)).toEqual(NOW);
  });
  it('acepta una venta anotada horas antes', () => {
    const at = '2026-12-19T09:00:00Z';
    expect(resolveSoldAt(at, NOW)).toEqual(new Date(at));
  });
  it('recorta una hora en el futuro a ahora', () => {
    expect(resolveSoldAt('2026-12-20T09:00:00Z', NOW)).toEqual(NOW);
  });
  it('rechaza ventas de más de 30 días', () => {
    expect(() => resolveSoldAt('2026-10-01T00:00:00Z', NOW)).toThrow(
      BadRequestException
    );
  });
  it('rechaza una fecha inválida', () => {
    expect(() => resolveSoldAt('nope', NOW)).toThrow(BadRequestException);
  });
});

function build() {
  const prisma: any = {
    counterSale: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(async ({ data }: any) => ({
        id: 's1',
        ...data,
        total: new Prisma.Decimal(data.total),
      })),
    },
    product: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUnique: jest.fn().mockResolvedValue(null),
      update: jest.fn(),
    },
    $queryRaw: jest.fn().mockResolvedValue([{ id: 'p1' }]),
    $transaction: jest.fn((cb: (tx: any) => unknown) => cb(prisma)),
  };
  const resolver: any = { resolve: jest.fn().mockResolvedValue('c1') };
  const cash: any = { applyLateCashSale: jest.fn().mockResolvedValue(null) };
  return {
    service: new CounterSalesService(prisma, resolver, cash),
    prisma,
    cash,
  };
}

describe('CounterSalesService.create', () => {
  it('calcula el total en el servidor e ignora lo que diga el cliente', async () => {
    const { service, prisma } = build();
    const r = await service.create('c1', 'u1', dto({ total: 9999 }) as any);
    expect(prisma.counterSale.create.mock.calls[0][0].data.total).toBe(3);
    expect(r).toMatchObject({ duplicate: false, sale: { total: 3 } });
  });

  it('es idempotente: la misma venta devuelve la existente', async () => {
    const { service, prisma } = build();
    prisma.counterSale.findUnique.mockResolvedValue({
      id: 'old',
      clientId: 'x',
      soldAt: NOW,
      items: [],
      total: new Prisma.Decimal(3),
      currency: 'USD',
      paymentMethod: 'CASH',
      note: null,
    });
    const r = await service.create('c1', 'u1', dto() as any);
    expect(r.duplicate).toBe(true);
    expect(prisma.counterSale.create).not.toHaveBeenCalled();
  });

  it('una carrera por la restricción única devuelve la ganadora', async () => {
    const { service, prisma } = build();
    prisma.counterSale.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'x',
      })
    );
    prisma.counterSale.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'won',
        clientId: 'x',
        soldAt: NOW,
        items: [],
        total: new Prisma.Decimal(3),
        currency: 'USD',
        paymentMethod: 'CASH',
        note: null,
      });
    const r = await service.create('c1', 'u1', dto() as any);
    expect(r).toMatchObject({ duplicate: true, sale: { id: 'won' } });
  });

  it('rechaza total 0 y nombres vacíos', async () => {
    const { service } = build();
    await expect(
      service.create(
        'c1',
        'u1',
        dto({ items: [{ name: 'x', quantity: 1, unitPrice: 0 }] }) as any
      )
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.create(
        'c1',
        'u1',
        dto({ items: [{ name: '  ', quantity: 1, unitPrice: 5 }] }) as any
      )
    ).rejects.toThrow(BadRequestException);
  });

  it('guarda la moneda y el medio de pago', async () => {
    const { service, prisma } = build();
    await service.create(
      'c1',
      'u1',
      dto({ currency: 'VES', paymentMethod: 'PAGO_MOVIL' }) as any
    );
    expect(prisma.counterSale.create.mock.calls[0][0].data).toMatchObject({
      currency: 'VES',
      paymentMethod: 'PAGO_MOVIL',
      recordedBy: 'u1',
    });
  });
});

describe('CounterSalesService.listDay', () => {
  it('agrupa totales por moneda y medio de pago', async () => {
    const { service, prisma } = build();
    const row = (total: number, currency: string, paymentMethod: string) => ({
      id: Math.random().toString(),
      clientId: 'x',
      soldAt: NOW,
      items: [],
      total: new Prisma.Decimal(total),
      currency,
      paymentMethod,
      note: null,
    });
    prisma.counterSale.findMany.mockResolvedValue([
      row(5, 'USD', 'CASH'),
      row(2.5, 'USD', 'CASH'),
      row(10, 'USD', 'ZELLE'),
      row(300, 'VES', 'PAGO_MOVIL'),
    ]);
    const r = await service.listDay('c1', { day: '2026-12-19' });
    const usd = r.totals.find((t) => t.currency === 'USD')!;
    expect(usd).toMatchObject({ count: 3, total: 17.5 });
    expect(usd.byMethod).toEqual({ CASH: 7.5, ZELLE: 10 });
    expect(r.totals.find((t) => t.currency === 'VES')!.total).toBe(300);
  });

  it('rechaza un día inválido', async () => {
    const { service } = build();
    await expect(service.listDay('c1', { day: '2026-13-45' })).rejects.toThrow(
      BadRequestException
    );
  });
});

describe('stockLines', () => {
  it('solo mueve líneas con producto y cantidad entera', () => {
    expect(
      stockLines([
        { name: 'a', quantity: 2, unitPrice: 1, productId: 'p1' },
        { name: 'b', quantity: 0.5, unitPrice: 1, productId: 'p2' },
        { name: 'c', quantity: 1, unitPrice: 1 },
      ])
    ).toEqual([{ productId: 'p1', quantity: 2 }]);
  });
});

describe('CounterSalesService.create — inventario', () => {
  it('descuenta el stock de los productos ligados, solo del comercio', async () => {
    const { service, prisma } = build();
    prisma.product.findMany.mockResolvedValue([
      { id: 'p1', isBundle: false, bundleItems: [], recipeItems: [] },
    ]);
    prisma.product.findUnique.mockResolvedValue({
      name: 'Harina',
      stock: 8,
      minStock: 5,
      status: 'AVAILABLE',
    });
    await service.create(
      'c1',
      'u1',
      dto({
        items: [
          { name: 'Harina', quantity: 2, unitPrice: 1.5, productId: 'p1' },
        ],
      }) as any
    );
    expect(prisma.product.findMany.mock.calls[0][0].where).toMatchObject({
      commerceId: 'c1',
    });
    expect(prisma.product.updateMany).toHaveBeenCalledWith({
      where: { id: 'p1', commerceId: 'c1', stock: { gte: 2 } },
      data: { stock: { decrement: 2 } },
    });
    expect(
      prisma.counterSale.create.mock.calls[0][0].data.items[0].productId
    ).toBe('p1');
  });

  it('sin producto ligado no toca el inventario', async () => {
    const { service, prisma } = build();
    await service.create('c1', 'u1', dto() as any);
    expect(prisma.product.findMany).not.toHaveBeenCalled();
    expect(prisma.product.updateMany).not.toHaveBeenCalled();
  });

  it('un reenvío no descuenta dos veces', async () => {
    const { service, prisma } = build();
    prisma.counterSale.findUnique.mockResolvedValue({
      id: 'old',
      clientId: 'x',
      soldAt: NOW,
      items: [],
      total: new Prisma.Decimal(3),
      currency: 'USD',
      paymentMethod: 'CASH',
      note: null,
    });
    await service.create(
      'c1',
      'u1',
      dto({
        items: [{ name: 'a', quantity: 1, unitPrice: 1, productId: 'p1' }],
      }) as any
    );
    expect(prisma.product.updateMany).not.toHaveBeenCalled();
  });
});

describe('ventas por fracción', () => {
  it('fractionalLines separa las cantidades no enteras', () => {
    const items = [
      { name: 'a', quantity: 2, unitPrice: 1, productId: 'p1' },
      { name: 'b', quantity: 0.5, unitPrice: 1, productId: 'p2' },
      { name: 'c', quantity: 1.25, unitPrice: 1 },
    ];
    expect(fractionalLines(items)).toEqual([
      { productId: 'p2', quantity: 0.5 },
    ]);
    expect(stockLines(items)).toEqual([{ productId: 'p1', quantity: 2 }]);
  });

  it('una venta de 0,5 kg descuenta por fracción (un UPDATE atómico)', async () => {
    const { service, prisma } = build();
    prisma.product.findUnique.mockResolvedValue({
      name: 'Queso',
      stock: 4,
      minStock: 1,
      status: 'AVAILABLE',
    });
    await service.create(
      'c1',
      'u1',
      dto({
        items: [
          { name: 'Queso', quantity: 0.5, unitPrice: 8, productId: 'p1' },
        ],
      }) as any
    );
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.product.updateMany).not.toHaveBeenCalled();
  });
});

describe('venta en efectivo anotada tarde', () => {
  it('avisa a la caja solo si es efectivo (USD o Bs)', async () => {
    const { service, cash } = build();
    await service.create('c1', 'u1', dto() as any);
    expect(cash.applyLateCashSale).toHaveBeenCalledTimes(1);
    expect(cash.applyLateCashSale.mock.calls[0][1]).toBe('c1');

    cash.applyLateCashSale.mockClear();
    await service.create(
      'c1',
      'u1',
      dto({
        clientId: '22222222-2222-4222-8222-222222222222',
        paymentMethod: 'ZELLE',
      }) as any
    );
    expect(cash.applyLateCashSale).not.toHaveBeenCalled();
    // Efectivo en Bs también avisa, con su moneda.
    await service.create(
      'c1',
      'u1',
      dto({
        clientId: '33333333-3333-4333-8333-333333333333',
        currency: 'VES',
      }) as any
    );
    expect(cash.applyLateCashSale).toHaveBeenCalledTimes(1);
    expect(cash.applyLateCashSale.mock.calls[0][4]).toBe('VES');
  });

  it('un reenvío no vuelve a sumar a la caja', async () => {
    const { service, prisma, cash } = build();
    prisma.counterSale.findUnique.mockResolvedValue({
      id: 'old',
      clientId: 'x',
      soldAt: NOW,
      items: [],
      total: new Prisma.Decimal(3),
      currency: 'USD',
      paymentMethod: 'CASH',
      note: null,
    });
    await service.create('c1', 'u1', dto() as any);
    expect(cash.applyLateCashSale).not.toHaveBeenCalled();
  });
});
