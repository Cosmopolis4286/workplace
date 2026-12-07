import { Test, TestingModule } from '@nestjs/testing';
import { OrdersService } from '../../domains/operations/orders/orders.service';
import { PrismaService } from '../../prisma/prisma.service';
import { CommerceResolverService } from '../../common/commerce-resolver/commerce-resolver.service';
import { NotificationsService } from '../../domains/engagement/notifications/notifications.service';
import { PLAN_LIMITS_FACADE } from '../../domains/money/plans/plan-limits.facade';
import { TelegramService } from '../../domains/engagement/telegram/telegram.service';
import { PLATFORM_FEES_FACADE } from '../../domains/money/platform-fees/platform-fees.facade';
import { REPUTATION_FACADE } from '../../domains/reputation/reputation.facade';
import { ReceiptsService } from '../../domains/operations/receipts/receipts.service';
import { CashService } from '../../domains/operations/cash/cash.service';
import { OrderStatus, Prisma } from '@prisma/client';
import { CreateOrderDto } from '../../domains/operations/orders/dto/create-order.dto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { money } from '../money-matcher';

describe('OrdersService', () => {
  let service: OrdersService;

  const mockPrismaService = {
    order: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      aggregate: jest.fn(),
    },
    orderItem: {
      createMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    commerceSettings: {
      findUnique: jest.fn(),
    },
    customer: {
      update: jest.fn(),
      findFirst: jest.fn().mockResolvedValue({ id: 'cust-1' }),
    },
    commerce: {
      findUnique: jest.fn().mockResolvedValue(null),
    },
    product: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn().mockResolvedValue({}),
    },
    $transaction: jest.fn((callback: (tx: any) => unknown) =>
      callback(mockPrismaService)
    ),
  };

  const mockNotificationsService = {
    notifyNewOrder: jest.fn().mockResolvedValue(undefined),
    notifyOrderStatusChange: jest.fn().mockResolvedValue(undefined),
  };

  const mockPlanLimitsService = {
    assertOrderLimit: jest.fn(),
    checkOrderLimit: jest.fn(),
    hasReachedOrderLimit: jest.fn(),
  };

  const mockTelegramService = {
    notifyCustomer: jest.fn().mockResolvedValue(undefined),
  };

  const mockPlatformFeesService = {
    resolveFeeConfig: jest.fn().mockResolvedValue(null),
    calculateFee: jest.fn().mockReturnValue({ feeAmount: 0 }),
    chargeProviderFee: jest.fn().mockResolvedValue(undefined),
  };

  const mockReputationService = {
    recalculate: jest.fn().mockResolvedValue(undefined),
    getScore: jest.fn().mockResolvedValue(null),
  };

  const mockReceiptsService = {
    create: jest.fn().mockResolvedValue(undefined),
  };

  const mockCashService = {
    hasOpenSession: jest.fn().mockResolvedValue(true),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
        {
          provide: CommerceResolverService,
          useValue: { resolve: jest.fn(), resolveOrCreate: jest.fn() },
        },
        {
          provide: NotificationsService,
          useValue: mockNotificationsService,
        },
        {
          provide: PLAN_LIMITS_FACADE,
          useValue: mockPlanLimitsService,
        },
        {
          provide: TelegramService,
          useValue: mockTelegramService,
        },
        {
          provide: PLATFORM_FEES_FACADE,
          useValue: mockPlatformFeesService,
        },
        {
          provide: REPUTATION_FACADE,
          useValue: mockReputationService,
        },
        {
          provide: ReceiptsService,
          useValue: mockReceiptsService,
        },
        {
          provide: CashService,
          useValue: mockCashService,
        },
      ],
    }).compile();

    service = module.get<OrdersService>(OrdersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getStats', () => {
    // El servicio hace 6 consultas en paralelo; se responde según su forma, no
    // según el orden en que lleguen.
    const answerStats = (opts: {
      monthSum?: number | null;
      monthCount?: number;
      previousSum?: number | null;
      unpaidSum?: number | null;
      unpaidCount?: number;
      byStatus?: { status: string; _count: number }[];
      byMethod?: { paymentMethod: string; _count: number }[];
      total?: number;
    }) => {
      mockPrismaService.order.count.mockResolvedValue(opts.total ?? 0);
      mockPrismaService.order.groupBy.mockImplementation(({ by }: any) =>
        Promise.resolve(
          by[0] === 'status' ? (opts.byStatus ?? []) : (opts.byMethod ?? [])
        )
      );
      mockPrismaService.order.aggregate.mockImplementation(({ where }: any) => {
        if (where.paymentStatus === 'PENDING') {
          return Promise.resolve({
            _sum: { total: opts.unpaidSum ?? null },
            _count: { id: opts.unpaidCount ?? 0 },
          });
        }
        if (where.completedAt?.lt) {
          return Promise.resolve({ _sum: { total: opts.previousSum ?? null } });
        }
        return Promise.resolve({
          _sum: { total: opts.monthSum ?? null },
          _count: { id: opts.monthCount ?? 0 },
        });
      });
    };

    beforeEach(() => {
      mockPrismaService.commerceSettings.findUnique.mockResolvedValue({
        currency: 'USD',
      });
    });

    it('devuelve las cifras del comercio con una sola ventana mensual', async () => {
      answerStats({
        total: 100,
        byStatus: [
          { status: 'PENDING', _count: 20 },
          { status: 'CONFIRMED', _count: 30 },
          { status: 'DELIVERED', _count: 50 },
        ],
        monthSum: 5000,
        monthCount: 40,
        previousSum: 2500,
        unpaidSum: 300,
        unpaidCount: 6,
        byMethod: [
          { paymentMethod: 'CASH', _count: 3 },
          { paymentMethod: 'TRANSFER', _count: 9 },
        ],
      });

      const result = await service.getStats('commerce-123');

      expect(result).toEqual(
        expect.objectContaining({
          totalOrders: 100,
          activeOrders: 50,
          pendingOrders: 20,
          completedOrders: 50,
          cancelledOrders: 0,
          monthlyRevenue: 5000,
          monthlyCompletedOrders: 40,
          // El ticket promedio es el del MISMO mes (5000 / 40), no el de toda la historia.
          avgTicket: 125,
          previousMonthlyRevenue: 2500,
          currency: 'USD',
          unpaid: { count: 6, amount: 300 },
          byStatus: { PENDING: 20, CONFIRMED: 30, DELIVERED: 50 },
          byPaymentMethod: [
            { method: 'TRANSFER', count: 9 },
            { method: 'CASH', count: 3 },
          ],
        })
      );
      expect(result.period.timeZone).toBe('America/Caracas');
      expect(new Date(result.period.from).getTime()).toBeLessThanOrEqual(
        new Date(result.period.to).getTime()
      );
      expect(mockPrismaService.order.count).toHaveBeenCalledWith({
        where: { commerceId: 'commerce-123' },
      });
    });

    it('los ingresos son pedidos DELIVERED por fecha de entrega, del mes y del mes anterior', async () => {
      answerStats({});
      await service.getStats('commerce-123');

      const wheres = mockPrismaService.order.aggregate.mock.calls.map(
        (c: any[]) => c[0].where
      );
      const month = wheres.find(
        (w: any) => w.status === 'DELIVERED' && !w.completedAt.lt
      );
      const previous = wheres.find((w: any) => w.completedAt?.lt);
      expect(month.commerceId).toBe('commerce-123');
      expect(previous.completedAt.lt.getTime()).toBe(
        month.completedAt.gte.getTime()
      );
      // El mes anterior termina donde empieza este: sin huecos ni solapes.
      expect(previous.completedAt.gte.getTime()).toBeLessThan(
        previous.completedAt.lt.getTime()
      );
    });

    it('usa la moneda de los ajustes del comercio', async () => {
      mockPrismaService.commerceSettings.findUnique.mockResolvedValue({
        currency: 'VES',
      });
      answerStats({});
      const result = await service.getStats('commerce-123');
      expect(result.currency).toBe('VES');
    });

    it('sin ajustes guardados la moneda es USD', async () => {
      mockPrismaService.commerceSettings.findUnique.mockResolvedValue(null);
      answerStats({});
      const result = await service.getStats('commerce-123');
      expect(result.currency).toBe('USD');
    });

    it('sin pedidos todo queda en cero, sin dividir entre cero', async () => {
      answerStats({});
      const result = await service.getStats('commerce-123');

      expect(result).toEqual(
        expect.objectContaining({
          totalOrders: 0,
          activeOrders: 0,
          pendingOrders: 0,
          completedOrders: 0,
          cancelledOrders: 0,
          monthlyRevenue: 0,
          avgTicket: 0,
          monthlyCompletedOrders: 0,
          previousMonthlyRevenue: 0,
          unpaid: { count: 0, amount: 0 },
          byPaymentMethod: [],
        })
      );
    });
  });

  describe('getPlatformStats (SUPERADMIN/ADMIN)', () => {
    it('agrega los pedidos de TODOS los comercios, sin filtrar por commerceId', async () => {
      mockPrismaService.order.count.mockResolvedValue(500);
      mockPrismaService.order.groupBy.mockImplementation(({ by }: any) =>
        Promise.resolve(
          by[0] === 'status'
            ? [
                { status: 'PENDING', _count: 40 },
                { status: 'DELIVERED', _count: 400 },
                { status: 'CANCELLED', _count: 60 },
              ]
            : []
        )
      );
      mockPrismaService.order.aggregate.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where.paymentStatus === 'PENDING'
            ? { _sum: { total: null }, _count: { id: 0 } }
            : { _sum: { total: 100000 }, _count: { id: 400 } }
        )
      );

      const result = await service.getPlatformStats();

      expect(result).toEqual(
        expect.objectContaining({
          totalOrders: 500,
          activeOrders: 40,
          pendingOrders: 40,
          completedOrders: 400,
          cancelledOrders: 60,
          monthlyRevenue: 100000,
          avgTicket: 250,
          currency: 'USD',
        })
      );
      expect(mockPrismaService.order.count).toHaveBeenCalledWith({
        where: {},
      });
      const groupByArgs = mockPrismaService.order.groupBy.mock.calls[0][0];
      expect(groupByArgs.where).toEqual({});
      expect(
        mockPrismaService.commerceSettings.findUnique
      ).not.toHaveBeenCalled();
    });
  });

  describe('getPlatformRecent (SUPERADMIN/ADMIN)', () => {
    it('returns active orders across the platform with the commerce name attached', async () => {
      mockPrismaService.order.findMany.mockResolvedValue([
        {
          id: 'o1',
          status: 'PENDING',
          items: [{ id: 'i1' }],
          commerce: { id: 'c1', name: 'Comercio Uno' },
        },
      ]);
      mockPrismaService.order.count.mockResolvedValue(1);

      const result = await service.getPlatformRecent(10);

      expect(result.total).toBe(1);
      expect(result.data[0]).toMatchObject({
        id: 'o1',
        itemCount: 1,
        commerce: { name: 'Comercio Uno' },
      });
      const findManyArgs = mockPrismaService.order.findMany.mock.calls[0][0];
      expect(findManyArgs.where).not.toHaveProperty('commerceId');
      expect(findManyArgs.take).toBe(10);
    });

    it('clamps the limit to the [1, 50] range', async () => {
      mockPrismaService.order.findMany.mockResolvedValue([]);
      mockPrismaService.order.count.mockResolvedValue(0);

      await service.getPlatformRecent(500);
      expect(mockPrismaService.order.findMany.mock.calls[0][0].take).toBe(50);

      await service.getPlatformRecent(-5);
      expect(mockPrismaService.order.findMany.mock.calls[1][0].take).toBe(1);
    });
  });

  describe('create', () => {
    it('should create a new order successfully', async () => {
      const commerceId = 'commerce-123';
      const createOrderDto: CreateOrderDto = {
        customerName: 'John Doe',
        customerPhone: '+1234567890',
        items: [
          {
            productId: 'product-1',
            productName: 'Product 1',
            quantity: 2,
            unitPrice: 10,
          },
          {
            productId: 'product-2',
            productName: 'Product 2',
            quantity: 1,
            unitPrice: 20,
          },
        ],
        notes: 'Test order',
      };

      const mockOrder = {
        id: 'order-123',
        orderNumber: 'ORD-2026-0001',
        commerceId,
        status: 'PENDING',
        subtotal: 40,
        tax: 0,
        deliveryFee: 0,
        discount: 0,
        total: 40,
        customerName: 'John Doe',
        customerPhone: '+1234567890',
        notes: 'Test order',
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      mockPrismaService.commerceSettings.findUnique.mockResolvedValue(null);
      mockPrismaService.order.count.mockResolvedValue(0);
      mockPrismaService.order.create.mockResolvedValue(mockOrder);

      const result = await service.create(commerceId, createOrderDto);

      expect(result).toEqual(mockOrder);
      expect(mockPrismaService.order.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            commerceId,
            customerName: 'John Doe',
            customerPhone: '+1234567890',
            notes: 'Test order',
            total: money(40),
          }),
        })
      );
      expect(mockNotificationsService.notifyNewOrder).toHaveBeenCalled();
    });

    it('should throw error if order limit is reached', async () => {
      const commerceId = 'commerce-123';
      const userId = 'user-123';
      const createOrderDto: CreateOrderDto = {
        customerName: 'John Doe',
        customerPhone: '+1234567890',
        items: [
          {
            productId: 'product-1',
            productName: 'Product 1',
            quantity: 1,
            unitPrice: 10,
          },
        ],
      };

      mockPlanLimitsService.assertOrderLimit.mockRejectedValue(
        new Error('Order limit reached')
      );

      await expect(
        service.create(commerceId, createOrderDto, userId)
      ).rejects.toThrow('Order limit reached');
    });

    it('should throw error if no items provided', async () => {
      const commerceId = 'commerce-123';
      const createOrderDto: CreateOrderDto = {
        customerName: 'John Doe',
        items: [],
      };

      await expect(service.create(commerceId, createOrderDto)).rejects.toThrow(
        BadRequestException
      );
    });

    it('should throw error if discount exceeds subtotal+tax+deliveryFee', async () => {
      const commerceId = 'commerce-123';
      const createOrderDto: CreateOrderDto = {
        customerName: 'John Doe',
        items: [
          {
            productId: 'product-1',
            productName: 'Product 1',
            quantity: 1,
            unitPrice: 10,
          },
        ],
        discount: 999,
      };

      mockPrismaService.commerceSettings.findUnique.mockResolvedValue(null);

      await expect(service.create(commerceId, createOrderDto)).rejects.toThrow(
        BadRequestException
      );
      expect(mockPrismaService.order.create).not.toHaveBeenCalled();
    });

    it('calcula subtotal, IVA y total exactos al centavo y cuadra con las líneas', async () => {
      const commerceId = 'commerce-123';
      mockPrismaService.commerceSettings.findUnique.mockResolvedValue({
        tax: 16,
      });
      mockPrismaService.order.count.mockResolvedValue(0);
      mockPrismaService.order.create.mockResolvedValue({ id: 'order-1' });

      await service.create(commerceId, {
        customerName: 'John Doe',
        items: [
          // 3 × 0.1 = 0.30000000000000004 en Float
          { productId: 'p1', productName: 'A', quantity: 3, unitPrice: 0.1 },
          // 1.005 × 1: HALF_UP → 1.01 (Float daba 1.00)
          { productId: 'p2', productName: 'B', quantity: 1, unitPrice: 1.005 },
        ],
        deliveryFee: 0.2,
        discount: 0.1,
      } as CreateOrderDto);

      const data = mockPrismaService.order.create.mock.calls[0][0].data;
      const lines = data.items.create.map((i: any) => i.subtotal.toString());
      expect(lines).toEqual(['0.3', '1.01']);
      expect(data.subtotal.toString()).toBe('1.31');
      expect(data.tax.toString()).toBe('0.21'); // 1.31 × 16% = 0.2096
      // 1.31 + 0.21 + 0.2 − 0.1 = 1.62
      expect(data.total.toString()).toBe('1.62');
    });

    it('reintenta con el siguiente número si el correlativo ya existe (P2002)', async () => {
      mockPrismaService.commerceSettings.findUnique.mockResolvedValue(null);
      mockPrismaService.order.count.mockResolvedValue(3);
      const clash = new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['commerceId', 'orderNumber'] },
      });
      mockPrismaService.order.create
        .mockRejectedValueOnce(clash)
        .mockResolvedValueOnce({ id: 'order-1', orderNumber: 'ORD-X-0005' });

      await service.create('commerce-123', {
        customerName: 'John Doe',
        items: [
          { productId: 'p1', productName: 'A', quantity: 1, unitPrice: 1 },
        ],
      } as CreateOrderDto);

      const numbers = mockPrismaService.order.create.mock.calls.map(
        (c: any[]) => c[0].data.orderNumber
      );
      expect(numbers[0]).toMatch(/-0004$/);
      expect(numbers[1]).toMatch(/-0005$/);
    });

    it('should allow a discount equal to the order total', async () => {
      const commerceId = 'commerce-123';
      const createOrderDto: CreateOrderDto = {
        customerName: 'John Doe',
        items: [
          {
            productId: 'product-1',
            productName: 'Product 1',
            quantity: 1,
            unitPrice: 10,
          },
        ],
        discount: 10,
      };

      mockPrismaService.commerceSettings.findUnique.mockResolvedValue(null);
      mockPrismaService.order.count.mockResolvedValue(0);
      mockPrismaService.order.create.mockResolvedValue({
        id: 'order-1',
        total: 0,
      });

      await service.create(commerceId, createOrderDto);

      expect(mockPrismaService.order.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ total: money(0) }),
        })
      );
    });
  });

  describe('updateStatus', () => {
    it('should update order status successfully', async () => {
      const orderId = 'order-123';
      const commerceId = 'commerce-123';
      const newStatus: OrderStatus = 'CONFIRMED';

      const existingOrder = {
        id: orderId,
        orderNumber: 'ORD-2026-0001',
        status: 'PENDING',
        commerceId,
        customerId: null,
        total: 40,
        items: [],
      };

      const updatedOrder = {
        ...existingOrder,
        status: newStatus,
        updatedAt: new Date(),
        items: [],
      };

      mockPrismaService.order.findFirst.mockResolvedValue(existingOrder);
      mockPrismaService.order.update.mockResolvedValue(updatedOrder);

      const result = await service.updateStatus(orderId, commerceId, newStatus);

      expect(result).toEqual(updatedOrder);
      expect(mockPrismaService.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: orderId },
          data: expect.objectContaining({ status: newStatus }),
        })
      );
      expect(
        mockNotificationsService.notifyOrderStatusChange
      ).toHaveBeenCalled();
    });

    it('should throw error for invalid status transition', async () => {
      const orderId = 'order-123';
      const commerceId = 'commerce-123';
      const invalidStatus: OrderStatus = 'DELIVERED';

      const existingOrder = {
        id: orderId,
        orderNumber: 'ORD-2026-0001',
        status: 'PENDING',
        commerceId,
        customerId: null,
        total: 40,
        items: [],
      };

      mockPrismaService.order.findFirst.mockResolvedValue(existingOrder);

      await expect(
        service.updateStatus(orderId, commerceId, invalidStatus)
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw error if order not found', async () => {
      const orderId = 'order-123';
      const commerceId = 'commerce-123';
      const newStatus: OrderStatus = 'CONFIRMED';

      mockPrismaService.order.findFirst.mockResolvedValue(null);

      await expect(
        service.updateStatus(orderId, commerceId, newStatus)
      ).rejects.toThrow(NotFoundException);
    });

    it('rechaza completar una venta en efectivo si no hay caja abierta', async () => {
      const orderId = 'order-123';
      const commerceId = 'commerce-123';

      const existingOrder = {
        id: orderId,
        orderNumber: 'ORD-2026-0001',
        status: 'READY',
        commerceId,
        customerId: null,
        total: 40,
        paymentMethod: 'CASH',
        items: [],
      };

      mockPrismaService.order.findFirst.mockResolvedValue(existingOrder);
      mockCashService.hasOpenSession.mockResolvedValue(false);

      await expect(
        service.updateStatus(orderId, commerceId, 'DELIVERED')
      ).rejects.toThrow(BadRequestException);
      expect(mockPrismaService.order.update).not.toHaveBeenCalled();
    });

    it('permite completar una venta en efectivo si hay caja abierta, y emite el comprobante', async () => {
      const orderId = 'order-123';
      const commerceId = 'commerce-123';

      const existingOrder = {
        id: orderId,
        orderNumber: 'ORD-2026-0001',
        status: 'READY',
        commerceId,
        customerId: null,
        total: 40,
        paymentMethod: 'CASH',
        items: [],
      };

      mockPrismaService.order.findFirst.mockResolvedValue(existingOrder);
      mockPrismaService.order.update.mockResolvedValue({
        ...existingOrder,
        status: 'DELIVERED',
      });
      mockCashService.hasOpenSession.mockResolvedValue(true);

      await service.updateStatus(orderId, commerceId, 'DELIVERED');

      expect(mockPrismaService.order.update).toHaveBeenCalled();
      expect(mockReceiptsService.create).toHaveBeenCalledWith(
        commerceId,
        orderId
      );
    });

    it('no valida caja abierta para métodos de pago distintos de efectivo', async () => {
      const orderId = 'order-123';
      const commerceId = 'commerce-123';

      const existingOrder = {
        id: orderId,
        orderNumber: 'ORD-2026-0001',
        status: 'READY',
        commerceId,
        customerId: null,
        total: 40,
        paymentMethod: 'CARD',
        items: [],
      };

      mockPrismaService.order.findFirst.mockResolvedValue(existingOrder);
      mockPrismaService.order.update.mockResolvedValue({
        ...existingOrder,
        status: 'DELIVERED',
      });
      mockCashService.hasOpenSession.mockResolvedValue(false);

      await service.updateStatus(orderId, commerceId, 'DELIVERED');

      expect(mockPrismaService.order.update).toHaveBeenCalled();
    });
  });

  describe('cliente de otro comercio (IDOR)', () => {
    it('rechaza crear un pedido con un cliente que no es del comercio', async () => {
      mockPrismaService.customer.findFirst.mockResolvedValueOnce(null);
      mockPrismaService.order.create.mockClear();
      await expect(
        service.create('commerce-123', {
          customerName: 'X',
          customerId: 'cliente-ajeno',
          items: [
            { productId: 'p1', productName: 'P', quantity: 1, unitPrice: 5 },
          ],
        } as any)
      ).rejects.toThrow('no pertenece');
      expect(mockPrismaService.customer.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'cliente-ajeno', commerceId: 'commerce-123' },
        })
      );
      expect(mockPrismaService.order.create).not.toHaveBeenCalled();
    });

    it('un pedido listo se puede cancelar (devuelve el stock)', async () => {
      const ready = {
        id: 'order-9',
        orderNumber: 'ORD-9',
        status: 'READY',
        commerceId: 'commerce-123',
        customerId: null,
        total: 10,
        paymentMethod: 'CARD',
        items: [],
      };
      mockPrismaService.order.findFirst.mockResolvedValue(ready);
      mockPrismaService.order.update.mockResolvedValue({
        ...ready,
        status: 'CANCELLED',
      });
      await expect(
        service.updateStatus('order-9', 'commerce-123', 'CANCELLED')
      ).resolves.toMatchObject({ status: 'CANCELLED' });
    });
  });

  describe('estadísticas del cliente', () => {
    it('entregar no vuelve a sumar el total al cliente (ya se sumó al crear)', async () => {
      const existingOrder = {
        id: 'order-7',
        orderNumber: 'ORD-2026-0007',
        status: 'READY',
        commerceId: 'commerce-123',
        customerId: 'cust-1',
        total: 25,
        paymentMethod: 'CARD',
        items: [],
      };
      mockPrismaService.order.findFirst.mockResolvedValue(existingOrder);
      mockPrismaService.order.update.mockResolvedValue({
        ...existingOrder,
        status: 'DELIVERED',
      });
      mockPrismaService.customer.update.mockClear();

      await service.updateStatus('order-7', 'commerce-123', 'DELIVERED');

      expect(mockPrismaService.customer.update).not.toHaveBeenCalled();
    });
  });

  describe('mis pedidos (cliente, enlazados por correo)', () => {
    beforeEach(() => {
      mockPrismaService.order.findMany.mockReset().mockResolvedValue([]);
      mockPrismaService.order.count.mockReset().mockResolvedValue(0);
      mockPrismaService.order.groupBy.mockReset().mockResolvedValue([]);
      mockPrismaService.order.aggregate
        .mockReset()
        .mockResolvedValue({ _sum: { total: 0 } });
    });

    it('con el correo sin verificar no consulta ni devuelve pedidos ajenos', async () => {
      const res = await service.getMyOrders('victima@correo.com', false);
      expect(res).toMatchObject({ data: [], total: 0 });
      expect(mockPrismaService.order.findMany).not.toHaveBeenCalled();

      const stats = await service.getMyOrdersStats('victima@correo.com', false);
      expect(stats.totalOrders).toBe(0);
      expect(mockPrismaService.order.count).not.toHaveBeenCalled();
    });

    it('con el correo verificado compara sin distinguir mayúsculas', async () => {
      await service.getMyOrders('Ana@Correo.com', true);
      expect(mockPrismaService.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            customerEmail: { equals: 'Ana@Correo.com', mode: 'insensitive' },
          },
        })
      );
    });
  });

  describe('sin comisión en ventas del POS', () => {
    it('el total no suma comisión y al entregar no se registra ningún cargo', async () => {
      mockPlanLimitsService.assertOrderLimit.mockResolvedValue(undefined);
      mockPlatformFeesService.resolveFeeConfig.mockResolvedValue({
        rate: 10,
        payer: 'CLIENT',
      });
      mockPrismaService.order.count.mockResolvedValue(0);
      mockPrismaService.order.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'o-1', items: [], ...data })
      );
      mockPrismaService.commerceSettings.findUnique.mockResolvedValue({
        tax: 0,
      });

      const created: any = await service.create(
        'commerce-123',
        {
          customerName: 'Ana',
          items: [{ productName: 'Café', quantity: 1, unitPrice: 2 }],
        } as any,
        'employee-1'
      );
      expect(Number(created.total)).toBe(2);
      expect(created.platformFeeAmount).toBeUndefined();

      const existingOrder = {
        id: 'order-9',
        orderNumber: 'ORD-2026-0009',
        status: 'READY',
        commerceId: 'commerce-123',
        customerId: null,
        total: 44,
        paymentMethod: 'CARD',
        items: [],
      };
      mockPrismaService.order.findFirst.mockResolvedValue(existingOrder);
      mockPrismaService.order.update.mockResolvedValue({
        ...existingOrder,
        status: 'DELIVERED',
      });
      await service.updateStatus('order-9', 'commerce-123', 'DELIVERED');

      expect(mockPlatformFeesService.resolveFeeConfig).not.toHaveBeenCalled();
      expect(mockPlatformFeesService.chargeProviderFee).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('should return paginated orders', async () => {
      const commerceId = 'commerce-123';
      const queryDto = {
        page: '1',
        limit: '10',
        status: 'PENDING' as OrderStatus,
      };

      const mockOrders = [
        { id: 'order-1', status: 'PENDING', items: [{ id: 'item-1' }] },
        { id: 'order-2', status: 'PENDING', items: [] },
      ];

      mockPrismaService.order.findMany.mockResolvedValue(mockOrders);
      mockPrismaService.order.count.mockResolvedValue(2);

      const result = await service.findAll(commerceId, queryDto);

      expect(result).toEqual({
        data: [
          {
            id: 'order-1',
            status: 'PENDING',
            items: [{ id: 'item-1' }],
            itemCount: 1,
          },
          { id: 'order-2', status: 'PENDING', items: [], itemCount: 0 },
        ],
        total: 2,
        page: 1,
        limit: 10,
        totalPages: 1,
      });
    });

    it('should apply filters correctly', async () => {
      const commerceId = 'commerce-123';
      const queryDto = {
        page: '1',
        limit: '10',
        status: 'CONFIRMED' as OrderStatus,
        dateFrom: '2024-01-01',
        dateTo: '2024-01-31',
      };

      mockPrismaService.order.findMany.mockResolvedValue([]);
      mockPrismaService.order.count.mockResolvedValue(0);

      await service.findAll(commerceId, queryDto);

      expect(mockPrismaService.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            commerceId,
            status: 'CONFIRMED',
            // Los filtros de fecha son días de Caracas (UTC-4), no del servidor
            createdAt: {
              gte: new Date('2024-01-01T00:00:00-04:00'),
              lte: new Date('2024-01-31T23:59:59.999-04:00'),
            },
          }),
          skip: 0,
          take: 10,
          orderBy: { createdAt: 'desc' },
        })
      );
    });
  });

  describe('findOne', () => {
    it('should return order by id', async () => {
      const orderId = 'order-123';
      const commerceId = 'commerce-123';

      const mockOrder = {
        id: orderId,
        commerceId,
        status: 'PENDING',
        items: [],
        customer: null,
      };

      mockPrismaService.order.findFirst.mockResolvedValue(mockOrder);

      const result = await service.findOne(orderId, commerceId);

      expect(result).toEqual(mockOrder);
      expect(mockPrismaService.order.findFirst).toHaveBeenCalledWith({
        where: { id: orderId, commerceId },
        include: expect.objectContaining({ items: true }),
      });
    });

    it('should throw error if order not found', async () => {
      const orderId = 'order-123';
      const commerceId = 'commerce-123';

      mockPrismaService.order.findFirst.mockResolvedValue(null);

      await expect(service.findOne(orderId, commerceId)).rejects.toThrow(
        NotFoundException
      );
    });
  });

  describe('inventario del POS', () => {
    const commerceId = 'commerce-123';
    const saleOrder = {
      id: 'order-1',
      orderNumber: 'ORD-2026-0001',
      commerceId,
      status: 'PENDING',
      total: 30,
      items: [
        { productId: 'p-cafe', quantity: 2 },
        { productId: 'p-combo', quantity: 1 },
        { productId: null, quantity: 1 }, // ítem libre sin producto
      ],
    };

    beforeEach(() => {
      mockPrismaService.product.findMany.mockResolvedValue([
        { id: 'p-cafe', isBundle: false, bundleItems: [], recipeItems: [] },
        {
          id: 'p-combo',
          isBundle: true,
          recipeItems: [],
          bundleItems: [
            { componentProductId: 'p-cafe', quantity: 1 },
            { componentProductId: 'p-pan', quantity: 2 },
          ],
        },
      ]);
      mockPrismaService.product.findUnique.mockResolvedValue({
        name: 'Café',
        stock: 10,
        minStock: 2,
        status: 'AVAILABLE',
      });
      mockPrismaService.product.updateMany.mockResolvedValue({ count: 1 });
    });

    it('vender descuenta el stock, y un combo descuenta sus componentes', async () => {
      mockPrismaService.commerceSettings.findUnique.mockResolvedValue(null);
      mockPrismaService.order.count.mockResolvedValue(0);
      mockPrismaService.order.create.mockResolvedValue(saleOrder);

      await service.create(commerceId, {
        customerName: 'Ana',
        items: [
          {
            productId: 'p-cafe',
            productName: 'Café',
            quantity: 2,
            unitPrice: 5,
          },
          {
            productId: 'p-combo',
            productName: 'Combo',
            quantity: 1,
            unitPrice: 20,
          },
        ],
      } as CreateOrderDto);

      const calls = mockPrismaService.product.updateMany.mock.calls.map(
        ([a]: any[]) => a
      );
      // Café: 2 sueltos + 1 del combo; pan: 2 del combo.
      expect(calls).toContainEqual({
        where: { id: 'p-cafe', commerceId, stock: { gte: 3 } },
        data: { stock: { decrement: 3 } },
      });
      expect(calls).toContainEqual({
        where: { id: 'p-pan', commerceId, stock: { gte: 2 } },
        data: { stock: { decrement: 2 } },
      });
    });

    it('un plato con receta descuenta sus insumos, no su propio stock', async () => {
      mockPrismaService.commerceSettings.findUnique.mockResolvedValue(null);
      mockPrismaService.order.count.mockResolvedValue(0);
      mockPrismaService.order.create.mockResolvedValue({
        ...saleOrder,
        items: [{ productId: 'p-pizza', quantity: 2 }],
      });
      mockPrismaService.product.findMany.mockResolvedValue([
        {
          id: 'p-pizza',
          isBundle: false,
          bundleItems: [],
          recipeItems: [
            { ingredientProductId: 'p-harina', quantity: 200 },
            { ingredientProductId: 'p-queso', quantity: 50 },
          ],
        },
      ]);

      await service.create(commerceId, {
        customerName: 'Ana',
        items: [
          {
            productId: 'p-pizza',
            productName: 'Pizza',
            quantity: 2,
            unitPrice: 8,
          },
        ],
      } as CreateOrderDto);

      const calls = mockPrismaService.product.updateMany.mock.calls.map(
        ([a]: any[]) => a
      );
      expect(calls).toContainEqual({
        where: { id: 'p-harina', commerceId, stock: { gte: 400 } },
        data: { stock: { decrement: 400 } },
      });
      expect(calls).toContainEqual({
        where: { id: 'p-queso', commerceId, stock: { gte: 100 } },
        data: { stock: { decrement: 100 } },
      });
      expect(calls.find((c: any) => c.where.id === 'p-pizza')).toBeUndefined();
    });

    it('sin stock suficiente la venta no se bloquea: el stock queda en 0', async () => {
      mockPrismaService.commerceSettings.findUnique.mockResolvedValue(null);
      mockPrismaService.order.count.mockResolvedValue(0);
      mockPrismaService.order.create.mockResolvedValue({
        ...saleOrder,
        items: [{ productId: 'p-cafe', quantity: 5 }],
      });
      mockPrismaService.product.updateMany
        .mockResolvedValueOnce({ count: 0 }) // no alcanza
        .mockResolvedValueOnce({ count: 1 }); // se pone en 0
      mockPrismaService.product.findUnique.mockResolvedValue({
        name: 'Café',
        stock: 0,
        minStock: 2,
        status: 'AVAILABLE',
      });

      await expect(
        service.create(commerceId, {
          customerName: 'Ana',
          items: [
            {
              productId: 'p-cafe',
              productName: 'Café',
              quantity: 5,
              unitPrice: 5,
            },
          ],
        } as CreateOrderDto)
      ).resolves.toBeDefined();

      expect(mockPrismaService.product.updateMany).toHaveBeenLastCalledWith({
        where: { id: 'p-cafe', commerceId },
        data: { stock: 0 },
      });
      expect(mockPrismaService.product.update).toHaveBeenCalledWith({
        where: { id: 'p-cafe' },
        data: { status: 'OUT_OF_STOCK' },
      });
    });

    it('cancelar devuelve el stock', async () => {
      mockPrismaService.order.findFirst.mockResolvedValue(saleOrder);
      mockPrismaService.order.update.mockResolvedValue({
        ...saleOrder,
        status: 'CANCELLED',
      });

      await service.updateStatus('order-1', commerceId, 'CANCELLED' as any);

      const calls = mockPrismaService.product.updateMany.mock.calls.map(
        ([a]: any[]) => a
      );
      expect(calls).toContainEqual({
        where: { id: 'p-cafe', commerceId },
        data: { stock: { increment: 3 } },
      });
    });

    it('borrar un pedido pendiente devuelve el stock', async () => {
      mockPrismaService.order.findFirst.mockResolvedValue(saleOrder);
      mockPrismaService.order.delete.mockResolvedValue(saleOrder);

      await service.remove('order-1', commerceId);

      const calls = mockPrismaService.product.updateMany.mock.calls.map(
        ([a]: any[]) => a
      );
      expect(calls).toContainEqual({
        where: { id: 'p-pan', commerceId },
        data: { stock: { increment: 2 } },
      });
    });
  });

  describe('remove', () => {
    it('should delete order successfully', async () => {
      const orderId = 'order-123';
      const commerceId = 'commerce-123';

      const existingOrder = {
        id: orderId,
        commerceId,
        status: 'PENDING',
        items: [],
        customer: null,
        orderNumber: 'ORD-2026-0001',
        total: 40,
      };

      mockPrismaService.order.findFirst.mockResolvedValue(existingOrder);
      mockPrismaService.order.delete.mockResolvedValue(existingOrder);

      const result = await service.remove(orderId, commerceId);

      expect(result).toEqual({ message: 'Pedido eliminado' });
      expect(mockPrismaService.order.delete).toHaveBeenCalledWith({
        where: { id: orderId },
      });
    });

    it('should throw error if order is not in PENDING status', async () => {
      const orderId = 'order-123';
      const commerceId = 'commerce-123';

      const existingOrder = {
        id: orderId,
        commerceId,
        status: 'CONFIRMED',
        items: [],
        customer: null,
      };

      mockPrismaService.order.findFirst.mockResolvedValue(existingOrder);

      await expect(service.remove(orderId, commerceId)).rejects.toThrow(
        BadRequestException
      );
    });

    it('should throw error if order not found', async () => {
      const orderId = 'order-123';
      const commerceId = 'commerce-123';

      mockPrismaService.order.findFirst.mockResolvedValue(null);

      await expect(service.remove(orderId, commerceId)).rejects.toThrow(
        NotFoundException
      );
    });
  });
});
