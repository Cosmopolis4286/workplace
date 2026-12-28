import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ProductStatus } from '@prisma/client';
import { CatalogService } from '../../domains/commerce-core/catalog/catalog.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../../domains/engagement/notifications/notifications.service';
import {
  EscrowFacade,
  ESCROW_FACADE,
} from '../../domains/money/escrow/escrow.facade';
import {
  PlatformFeesFacade,
  PLATFORM_FEES_FACADE,
} from '../../domains/money/platform-fees/platform-fees.facade';
import { InsufficientEscrowFundsError } from '../../domains/money/wallets/wallet.errors';
import { money } from '../money-matcher';

import { DELIVERY_FACADE } from '../../domains/operations/delivery/delivery.facade';
describe('CatalogService', () => {
  // Estas pruebas cubren el Pago Protegido encendido; el modo apagado (por
  // defecto) se prueba en protected-payments-disabled.test.ts.
  const previousProtectedPayments = process.env.PROTECTED_PAYMENTS_ENABLED;
  beforeAll(() => {
    process.env.PROTECTED_PAYMENTS_ENABLED = 'true';
  });
  afterAll(() => {
    if (previousProtectedPayments === undefined) {
      delete process.env.PROTECTED_PAYMENTS_ENABLED;
    } else {
      process.env.PROTECTED_PAYMENTS_ENABLED = previousProtectedPayments;
    }
  });

  let service: CatalogService;
  let mockPrismaService: any;
  let mockNotificationsService: Partial<NotificationsService>;
  let mockEscrowService: Partial<EscrowFacade>;
  let mockPlatformFeesService: Partial<PlatformFeesFacade>;

  const REQUESTER_ID = 'requester-1';
  const PRODUCT_ID = 'product-1';
  const BUNDLE_ID = 'bundle-1';
  const COMPONENT_ID = 'component-1';
  const COMMERCE_ID = 'commerce-1';

  function baseProduct(overrides: Partial<any> = {}) {
    return {
      id: PRODUCT_ID,
      name: 'Torta de chocolate',
      price: 25,
      status: ProductStatus.AVAILABLE,
      forSale: true,
      isBundle: false,
      commerceId: COMMERCE_ID,
      commerce: { name: 'Pastelería Ana', user: { isActive: true } },
      bundleItems: [],
      recipeItems: [],
      minStock: 5,
      stock: 100,
      ...overrides,
    };
  }

  function baseDto(overrides: Partial<any> = {}) {
    return {
      commerceId: COMMERCE_ID,
      items: [{ productId: PRODUCT_ID, quantity: 2 }],
      deliveryType: 'HOME_DELIVERY',
      buyerName: 'Cliente Uno',
      buyerPhone: '+58111',
      ...overrides,
    };
  }

  beforeEach(async () => {
    mockPrismaService = {
      product: {
        findMany: jest.fn(),
        updateMany: jest.fn(),
        findUnique: jest.fn().mockResolvedValue({ stock: 98 }),
        update: jest.fn(),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      serviceRequest: { groupBy: jest.fn().mockResolvedValue([]) },
      counterSale: { findMany: jest.fn().mockResolvedValue([]) },
      catalogOrder: {
        groupBy: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        // Pedidos sin atender del comprador (límite antiabuso).
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn(),
      },
      catalogBuyerBlock: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn(),
        deleteMany: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      catalogOrderItem: { findMany: jest.fn().mockResolvedValue([]) },
      productBundleItem: { findMany: jest.fn().mockResolvedValue([]) },
      productRecipeItem: { findMany: jest.fn().mockResolvedValue([]) },
      commerce: { findUnique: jest.fn() },
      order: { findFirst: jest.fn() },
      loyaltyRedemption: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
      },
      follow: { findUnique: jest.fn().mockResolvedValue(null) },
      platformSetting: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn((callback: (tx: any) => unknown) =>
        callback(mockPrismaService)
      ),
    };
    mockNotificationsService = {
      notifyLoyaltyStamp: jest.fn().mockResolvedValue(undefined),
      notifyNewCatalogOrder: jest.fn().mockResolvedValue(undefined),
      notifyLowStock: jest.fn().mockResolvedValue(undefined),
      notifyEscrowDisputeOpened: jest.fn().mockResolvedValue(undefined),
    };
    mockEscrowService = {
      hold: jest.fn().mockResolvedValue({}),
      release: jest.fn().mockResolvedValue({}),
      refund: jest.fn().mockResolvedValue({}),
      openDispute: jest.fn().mockResolvedValue({}),
    };
    mockPlatformFeesService = {
      resolveFeeConfig: jest.fn().mockResolvedValue(null),
      calculateFee: jest.fn(),
      chargeProviderFee: jest.fn().mockResolvedValue(null),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CatalogService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: NotificationsService, useValue: mockNotificationsService },
        { provide: ESCROW_FACADE, useValue: mockEscrowService },
        { provide: PLATFORM_FEES_FACADE, useValue: mockPlatformFeesService },
        {
          provide: DELIVERY_FACADE,
          useValue: {
            cancelForCatalogOrder: jest
              .fn()
              .mockResolvedValue({ cancelled: false }),
          },
        },
      ],
    }).compile();

    service = module.get<CatalogService>(CatalogService);
  });

  describe('getReorder (pedir de nuevo)', () => {
    const order = {
      commerceId: COMMERCE_ID,
      commerceName: 'Pastelería Ana',
      items: [
        { productId: 'p1', productName: 'Torta', unitPrice: 25, quantity: 2 },
        { productId: 'p2', productName: 'Pan', unitPrice: 1, quantity: 6 },
        { productId: 'p3', productName: 'Quesillo', unitPrice: 4, quantity: 1 },
      ],
    };

    it('solo el comprador puede pedirlo de nuevo', async () => {
      mockPrismaService.catalogOrder.findFirst.mockResolvedValue(null);
      await expect(service.getReorder('o1', 'otra-persona')).rejects.toThrow(
        'Pedido no encontrado'
      );
      expect(mockPrismaService.catalogOrder.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'o1', requesterId: 'otra-persona' },
        })
      );
    });

    it('devuelve lo disponible con el precio de hoy y avisa de lo que ya no está', async () => {
      mockPrismaService.catalogOrder.findFirst.mockResolvedValue(order);
      jest.spyOn(service, 'findPublicByIds').mockResolvedValue([
        { id: 'p1', price: 25 },
        { id: 'p2', price: 1.5 },
      ] as any);
      const res = await service.getReorder('o1', REQUESTER_ID);
      expect(service.findPublicByIds).toHaveBeenCalledWith(
        ['p1', 'p2', 'p3'],
        REQUESTER_ID
      );
      expect(res.commerceName).toBe('Pastelería Ana');
      expect(res.items.map((i) => [i.product.id, i.quantity])).toEqual([
        ['p1', 2],
        ['p2', 6],
      ]);
      expect(res.unavailable).toEqual(['Quesillo']);
      expect(res.priceChanges).toEqual([{ name: 'Pan', was: 1, now: 1.5 }]);
    });
  });

  describe('getReorderFromFoodOrder (pedir de nuevo un pedido de comida)', () => {
    const user = {
      id: REQUESTER_ID,
      email: 'Ana@Mail.com',
      emailVerified: true,
    };
    const foodOrder = {
      commerce: { id: COMMERCE_ID, name: 'Comidas Luis' },
      items: [
        { productId: 'p1', productName: 'Pabellón', unitPrice: 5, quantity: 2 },
        {
          productId: null,
          productName: 'Cobro suelto',
          unitPrice: 1,
          quantity: 1,
        },
        { productId: 'p3', productName: 'Jugo', unitPrice: 2, quantity: 1 },
      ],
    };

    it('sin correo verificado ni siquiera consulta pedidos', async () => {
      await expect(
        service.getReorderFromFoodOrder('o1', { ...user, emailVerified: false })
      ).rejects.toThrow('Pedido no encontrado');
      expect(mockPrismaService.order.findFirst).not.toHaveBeenCalled();
    });

    it('solo si el pedido está a nombre de su correo', async () => {
      mockPrismaService.order.findFirst.mockResolvedValue(null);
      await expect(service.getReorderFromFoodOrder('o1', user)).rejects.toThrow(
        'Pedido no encontrado'
      );
      expect(mockPrismaService.order.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'o1',
            customerEmail: { equals: 'Ana@Mail.com', mode: 'insensitive' },
          },
        })
      );
    });

    it('arma el pedido con lo de hoy y avisa de lo que no se puede repetir', async () => {
      mockPrismaService.order.findFirst.mockResolvedValue(foodOrder);
      jest
        .spyOn(service, 'findPublicByIds')
        .mockResolvedValue([{ id: 'p1', price: 6 }] as any);
      const res = await service.getReorderFromFoodOrder('o1', user);
      expect(service.findPublicByIds).toHaveBeenCalledWith(
        ['p1', 'p3'],
        REQUESTER_ID
      );
      expect(res.commerceName).toBe('Comidas Luis');
      expect(res.items.map((i) => [i.product.id, i.quantity])).toEqual([
        ['p1', 2],
      ]);
      expect(res.unavailable).toEqual(['Jugo', 'Cobro suelto']);
      expect(res.priceChanges).toEqual([{ name: 'Pabellón', was: 5, now: 6 }]);
    });
  });

  describe('bloqueo de compradores', () => {
    it('un comprador bloqueado no puede crear pedidos en ese comercio', async () => {
      mockPrismaService.catalogBuyerBlock.findUnique.mockResolvedValueOnce({
        id: 'b1',
      });
      await expect(
        service.createOrder(baseDto() as any, REQUESTER_ID)
      ).rejects.toThrow('no puede recibir pedidos tuyos');
      expect(mockPrismaService.catalogOrder.create).not.toHaveBeenCalled();
    });

    it('bloquear desde un pedido ajeno es Forbidden', async () => {
      mockPrismaService.catalogOrder.findUnique = jest
        .fn()
        .mockResolvedValue({ commerceId: 'otro', requesterId: 'u9' });
      await expect(
        service.blockBuyerFromOrder('o1', 'mi-comercio')
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrismaService.catalogBuyerBlock.upsert).not.toHaveBeenCalled();
    });

    it('bloquea al comprador del pedido (idempotente) y recorta el motivo', async () => {
      mockPrismaService.catalogOrder.findUnique = jest
        .fn()
        .mockResolvedValue({ commerceId: 'c1', requesterId: 'u9' });
      await service.blockBuyerFromOrder('o1', 'c1', ` ${'x'.repeat(300)} `);
      const arg = mockPrismaService.catalogBuyerBlock.upsert.mock.calls[0][0];
      expect(arg.where).toEqual({
        commerceId_userId: { commerceId: 'c1', userId: 'u9' },
      });
      expect(arg.create.reason).toHaveLength(200);
      expect(arg.update).toEqual({});
    });

    it('un pedido sin cuenta asociada no se puede bloquear', async () => {
      mockPrismaService.catalogOrder.findUnique = jest
        .fn()
        .mockResolvedValue({ commerceId: 'c1', requesterId: null });
      await expect(service.blockBuyerFromOrder('o1', 'c1')).rejects.toThrow(
        BadRequestException
      );
    });

    it('desbloquear borra solo el bloqueo de ese comercio', async () => {
      await service.unblockBuyer('c1', 'u9');
      expect(
        mockPrismaService.catalogBuyerBlock.deleteMany
      ).toHaveBeenCalledWith({ where: { commerceId: 'c1', userId: 'u9' } });
    });
  });

  describe('createOrder', () => {
    it('rechaza un 4.º pedido sin atender al mismo comercio', async () => {
      mockPrismaService.catalogOrder.count
        .mockResolvedValueOnce(3) // en este comercio
        .mockResolvedValueOnce(3); // en total
      await expect(
        service.createOrder(baseDto() as any, REQUESTER_ID)
      ).rejects.toThrow('esperando respuesta de este comercio');
      expect(mockPrismaService.catalogOrder.count).toHaveBeenCalledWith({
        where: {
          requesterId: REQUESTER_ID,
          commerceId: expect.any(String),
          status: { in: ['PENDING', 'SEEN'] },
        },
      });
    });

    it('rechaza más de 10 pedidos sin atender en total', async () => {
      mockPrismaService.catalogOrder.count
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(10);
      await expect(
        service.createOrder(baseDto() as any, REQUESTER_ID)
      ).rejects.toThrow('antes de pedir más');
    });

    it('lanza NotFoundException si el producto no existe', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([]);

      await expect(
        service.createOrder(baseDto() as any, REQUESTER_ID)
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(mockPrismaService.catalogOrder.create).not.toHaveBeenCalled();
    });

    it('lanza NotFoundException si el producto no está disponible (forSale=false)', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([
        baseProduct({ forSale: false }),
      ]);

      await expect(
        service.createOrder(baseDto() as any, REQUESTER_ID)
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('no se puede pedir a un comercio cuya cuenta está suspendida', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([
        baseProduct({
          commerce: { name: 'Pastelería Ana', user: { isActive: false } },
        }),
      ]);

      await expect(
        service.createOrder(baseDto() as any, REQUESTER_ID)
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(mockPrismaService.catalogOrder.create).not.toHaveBeenCalled();
    });

    it('no se puede pedir a una tienda oculta (ni por id de producto)', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([
        baseProduct({
          commerce: {
            name: 'Pastelería Ana',
            isPublic: false,
            user: { isActive: true },
          },
        }),
      ]);

      await expect(
        service.createOrder(baseDto() as any, REQUESTER_ID)
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(mockPrismaService.catalogOrder.create).not.toHaveBeenCalled();
    });

    it('el error indica cuál producto del pedido ya no está disponible', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([
        baseProduct({ status: ProductStatus.OUT_OF_STOCK }),
      ]);
      const dto = baseDto() as any;

      const err: any = await service
        .createOrder(dto, REQUESTER_ID)
        .catch((e) => e);

      expect(err).toBeInstanceOf(NotFoundException);
      expect(err.getResponse()).toMatchObject({
        message: 'Producto no disponible',
        errorCode: 'PRODUCT_UNAVAILABLE',
        productId: dto.items[0].productId,
      });
    });

    it('lanza NotFoundException si el producto no está AVAILABLE', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([
        baseProduct({ status: ProductStatus.OUT_OF_STOCK }),
      ]);

      await expect(
        service.createOrder(baseDto() as any, REQUESTER_ID)
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rechaza si el commerceId del body no coincide con el dueño real del producto', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([
        baseProduct({ commerceId: 'otro-comercio' }),
      ]);

      await expect(
        service.createOrder(baseDto() as any, REQUESTER_ID)
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(mockPrismaService.catalogOrder.create).not.toHaveBeenCalled();
    });

    it('calcula totalEstimate exacto al centavo (3 × 0.1 = 0.3)', async () => {
      mockPrismaService.product.findMany.mockImplementation(({ select }: any) =>
        Promise.resolve(
          select?.minStock
            ? [{ id: PRODUCT_ID, minStock: 5, name: 'Chicle' }]
            : [baseProduct({ price: '0.10' })]
        )
      );
      mockPrismaService.product.updateMany.mockResolvedValue({ count: 1 });
      mockPrismaService.catalogOrder.create.mockImplementation(
        ({ data }: any) =>
          Promise.resolve({ id: 'order-1', ...data, items: data.items.create })
      );

      const result = await service.createOrder(
        baseDto({ items: [{ productId: PRODUCT_ID, quantity: 3 }] }) as any,
        REQUESTER_ID
      );

      expect(0.1 * 3).not.toBe(0.3);
      expect(result.data.totalEstimate.toString()).toBe('0.3');
    });

    it('deriva productName/commerceName/unitPrice/totalEstimate del producto real, no del body', async () => {
      mockPrismaService.product.findMany.mockImplementation(({ select }: any) =>
        Promise.resolve(
          select?.minStock
            ? [{ id: PRODUCT_ID, minStock: 5, name: 'Torta de chocolate' }]
            : [baseProduct()]
        )
      );
      mockPrismaService.product.updateMany.mockResolvedValue({ count: 1 });
      mockPrismaService.catalogOrder.create.mockImplementation(
        ({ data }: any) =>
          Promise.resolve({ id: 'order-1', ...data, items: data.items.create })
      );

      const result = await service.createOrder(baseDto() as any, REQUESTER_ID);

      expect(result.data.commerceName).toBe('Pastelería Ana');
      expect(result.data.totalEstimate).toEqual(money(50)); // price 25 * quantity 2
      expect(result.data.items[0]).toMatchObject({
        productId: PRODUCT_ID,
        productName: 'Torta de chocolate',
        unitPrice: 25,
        quantity: 2,
        isBundle: false,
      });
    });

    describe('tarjeta de sellos al pedir', () => {
      const settings = {
        loyaltyEnabled: true,
        loyaltyStampsRequired: 10,
        loyaltyReward: 'Un café gratis',
      };
      function prepare(over: any = {}) {
        mockPrismaService.product.findMany.mockImplementation(
          ({ select }: any) =>
            Promise.resolve(
              select?.minStock
                ? [{ id: PRODUCT_ID, minStock: 5, name: 'Torta de chocolate' }]
                : [baseProduct()]
            )
        );
        mockPrismaService.product.updateMany.mockResolvedValue({ count: 1 });
        mockPrismaService.commerce.findUnique.mockResolvedValue({
          userId: 'owner-1',
          settings: { ...settings, ...over },
        });
        mockPrismaService.catalogOrder.create.mockImplementation(
          ({ data }: any) =>
            Promise.resolve({
              id: 'order-1',
              ...data,
              items: data.items.create,
            })
        );
      }
      // catalogOrder.count también lo usa el límite de pedidos sin atender.
      const withStamps = (stamps: number) =>
        mockPrismaService.catalogOrder.count.mockImplementation(
          ({ where }: any) =>
            Promise.resolve(where.status === 'CLOSED' ? stamps : 0)
        );
      const redeem = () =>
        service.createOrder(
          { ...baseDto(), redeemLoyalty: true, notes: 'Sin azúcar' } as any,
          REQUESTER_ID
        );

      it('con la tarjeta completa canjea el premio: lo anota en el pedido y registra el canje', async () => {
        prepare();
        withStamps(10);
        const result = await redeem();
        expect(result.data.notes).toBe(
          'Sin azúcar\n🎁 Premio de la tarjeta de sellos: Un café gratis'
        );
        expect(mockPrismaService.loyaltyRedemption.create).toHaveBeenCalledWith(
          {
            data: {
              userId: REQUESTER_ID,
              commerceId: COMMERCE_ID,
              orderId: expect.any(String),
              reward: 'Un café gratis',
              cycle: 1,
            },
          }
        );
      });

      it('con sellos de más sigue siendo un solo canje', async () => {
        prepare();
        withStamps(14);
        await redeem();
        expect(
          mockPrismaService.loyaltyRedemption.create
        ).toHaveBeenCalledTimes(1);
      });

      it('si faltan sellos el pedido no se crea', async () => {
        prepare();
        withStamps(9);
        await expect(redeem()).rejects.toThrow(
          'Todavía no completas tu tarjeta de sellos'
        );
        expect(mockPrismaService.catalogOrder.create).not.toHaveBeenCalled();
        expect(
          mockPrismaService.loyaltyRedemption.create
        ).not.toHaveBeenCalled();
      });

      it('una tienda sin programa (apagado o sin premio) no admite canje', async () => {
        for (const over of [
          { loyaltyEnabled: false },
          { loyaltyReward: '  ' },
        ]) {
          prepare(over);
          await expect(redeem()).rejects.toThrow('no tiene tarjeta de sellos');
        }
      });

      it('si otro pedido canjeó a la vez (índice único), se rechaza con un mensaje claro', async () => {
        prepare();
        withStamps(10);
        mockPrismaService.loyaltyRedemption.create.mockRejectedValue({
          code: 'P2002',
        });
        await expect(redeem()).rejects.toThrow(
          'Ya estás canjeando tu premio en otro pedido'
        );
      });

      it('sin pedir canje el pedido no toca la tarjeta', async () => {
        prepare();
        const result = await service.createOrder(
          baseDto() as any,
          REQUESTER_ID
        );
        expect(result.data.notes).toBeNull();
        expect(
          mockPrismaService.loyaltyRedemption.create
        ).not.toHaveBeenCalled();
      });
    });

    describe('franja de retiro', () => {
      function prepare() {
        mockPrismaService.product.findMany.mockImplementation(
          ({ select }: any) =>
            Promise.resolve(
              select?.minStock
                ? [{ id: PRODUCT_ID, minStock: 5, name: 'Torta de chocolate' }]
                : [baseProduct()]
            )
        );
        mockPrismaService.product.updateMany.mockResolvedValue({ count: 1 });
        mockPrismaService.catalogOrder.create.mockImplementation(
          ({ data }: any) =>
            Promise.resolve({
              id: 'order-1',
              ...data,
              items: data.items.create,
            })
        );
      }

      it('guarda la franja cuando el pedido es para recoger', async () => {
        prepare();
        const result = await service.createOrder(
          {
            ...baseDto(),
            deliveryType: 'PICKUP',
            pickupWindow: 'TODAY_EVENING',
          } as any,
          REQUESTER_ID
        );
        expect(result.data.pickupWindow).toBe('TODAY_EVENING');
      });

      it('la descarta si el pedido es a domicilio', async () => {
        prepare();
        const result = await service.createOrder(
          {
            ...baseDto(),
            deliveryType: 'HOME_DELIVERY',
            pickupWindow: 'TODAY_EVENING',
          } as any,
          REQUESTER_ID
        );
        expect(result.data.pickupWindow).toBeNull();
      });

      it('sin franja queda en null (el comercio avisa cuando esté listo)', async () => {
        prepare();
        const result = await service.createOrder(
          { ...baseDto(), deliveryType: 'PICKUP' } as any,
          REQUESTER_ID
        );
        expect(result.data.pickupWindow).toBeNull();
      });
    });

    it('descuenta stock del producto y rechaza si no alcanza (stock insuficiente)', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([baseProduct()]);
      mockPrismaService.product.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.createOrder(baseDto() as any, REQUESTER_ID)
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(mockPrismaService.catalogOrder.create).not.toHaveBeenCalled();
    });

    it('un pack (isBundle) descuenta stock de sus componentes, no de sí mismo', async () => {
      const bundle = baseProduct({
        id: BUNDLE_ID,
        name: 'Combo Familiar',
        price: 40,
        isBundle: true,
        bundleItems: [{ componentProductId: COMPONENT_ID, quantity: 2 }],
      });
      mockPrismaService.product.findMany.mockImplementation(({ select }: any) =>
        Promise.resolve(
          select?.minStock
            ? [{ id: COMPONENT_ID, minStock: 5, name: 'Componente' }]
            : [bundle]
        )
      );
      mockPrismaService.product.updateMany.mockResolvedValue({ count: 1 });
      mockPrismaService.catalogOrder.create.mockImplementation(
        ({ data }: any) =>
          Promise.resolve({ id: 'order-1', ...data, items: data.items.create })
      );

      await service.createOrder(
        baseDto({ items: [{ productId: BUNDLE_ID, quantity: 3 }] }) as any,
        REQUESTER_ID
      );

      // 3 packs x 2 unidades del componente por pack = 6 a descontar del componente
      expect(mockPrismaService.product.updateMany).toHaveBeenCalledWith({
        where: { id: COMPONENT_ID, stock: { gte: 6 } },
        data: { stock: { decrement: 6 } },
      });
      // El pack en sí nunca se descuenta como stock propio
      expect(mockPrismaService.product.updateMany).not.toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: BUNDLE_ID,
            stock: expect.anything(),
          }),
        })
      );
    });

    it('incrementa salesCount y notifica al comercio con los datos reales', async () => {
      mockPrismaService.product.findMany.mockImplementation(({ select }: any) =>
        Promise.resolve(
          select?.minStock
            ? [{ id: PRODUCT_ID, minStock: 5, name: 'Torta de chocolate' }]
            : [baseProduct()]
        )
      );
      mockPrismaService.product.updateMany.mockResolvedValue({ count: 1 });
      mockPrismaService.catalogOrder.create.mockImplementation(
        ({ data }: any) =>
          Promise.resolve({ id: 'order-1', ...data, items: data.items.create })
      );

      await service.createOrder(baseDto() as any, REQUESTER_ID);

      expect(mockPrismaService.product.updateMany).toHaveBeenCalledWith({
        where: { id: PRODUCT_ID },
        data: { salesCount: { increment: 2 } },
      });
      expect(
        mockNotificationsService.notifyNewCatalogOrder
      ).toHaveBeenCalledWith(
        COMMERCE_ID,
        'Cliente Uno',
        'Torta de chocolate',
        2,
        50
      );
    });

    it('recalcula status a OUT_OF_STOCK y notifica stock bajo cuando el stock queda en 0', async () => {
      mockPrismaService.product.findMany.mockImplementation(({ select }: any) =>
        Promise.resolve(
          select?.minStock
            ? [{ id: PRODUCT_ID, minStock: 5, name: 'Torta de chocolate' }]
            : [baseProduct()]
        )
      );
      mockPrismaService.product.updateMany.mockResolvedValue({ count: 1 });
      mockPrismaService.product.findUnique.mockResolvedValue({ stock: 0 });
      mockPrismaService.catalogOrder.create.mockImplementation(
        ({ data }: any) =>
          Promise.resolve({ id: 'order-1', ...data, items: data.items.create })
      );

      await service.createOrder(baseDto() as any, REQUESTER_ID);

      expect(mockPrismaService.product.update).toHaveBeenCalledWith({
        where: { id: PRODUCT_ID },
        data: { status: 'OUT_OF_STOCK' },
      });
      expect(mockNotificationsService.notifyLowStock).toHaveBeenCalledWith(
        COMMERCE_ID,
        'Torta de chocolate',
        0
      );
    });

    it('no notifica stock bajo si el stock restante sigue por encima de minStock', async () => {
      mockPrismaService.product.findMany.mockImplementation(({ select }: any) =>
        Promise.resolve(
          select?.minStock
            ? [{ id: PRODUCT_ID, minStock: 5, name: 'Torta de chocolate' }]
            : [baseProduct()]
        )
      );
      mockPrismaService.product.updateMany.mockResolvedValue({ count: 1 });
      mockPrismaService.product.findUnique.mockResolvedValue({ stock: 98 });
      mockPrismaService.catalogOrder.create.mockImplementation(
        ({ data }: any) =>
          Promise.resolve({ id: 'order-1', ...data, items: data.items.create })
      );

      await service.createOrder(baseDto() as any, REQUESTER_ID);

      expect(mockNotificationsService.notifyLowStock).not.toHaveBeenCalled();
    });
  });

  describe('createOrder — Pago Protegido (escrow)', () => {
    function setupHappyPath() {
      mockPrismaService.product.findMany.mockImplementation(({ select }: any) =>
        Promise.resolve(
          select?.minStock
            ? [{ id: PRODUCT_ID, minStock: 5, name: 'Torta de chocolate' }]
            : [baseProduct()]
        )
      );
      mockPrismaService.product.updateMany.mockResolvedValue({ count: 1 });
      mockPrismaService.catalogOrder.create.mockImplementation(
        ({ data }: any) =>
          Promise.resolve({ id: data.id, ...data, items: data.items.create })
      );
    }

    it('does nothing with escrow when the commerce did not activate requiresEscrowForCatalogOrders', async () => {
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        userId: 'owner-1',
        settings: { requiresEscrowForCatalogOrders: false },
      });
      setupHappyPath();

      await service.createOrder(baseDto() as any, REQUESTER_ID);

      expect(mockEscrowService.hold).not.toHaveBeenCalled();
    });

    it('holds the escrow before touching stock when the commerce requires it', async () => {
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        userId: 'owner-1',
        settings: { requiresEscrowForCatalogOrders: true },
      });
      setupHappyPath();

      const result = await service.createOrder(baseDto() as any, REQUESTER_ID);

      expect(mockEscrowService.hold).toHaveBeenCalledWith(
        expect.objectContaining({
          entityType: 'CATALOG_ORDER',
          payerId: REQUESTER_ID,
          payeeId: 'owner-1',
          deltaAmount: money(50),
        })
      );
      expect(result.data.escrowStatus).toBe('HELD');
      expect(result.data.escrowAmount).toEqual(money(50));
    });

    it('with Pago Protegido turned off, creates the order without escrow even if the commerce requires it', async () => {
      process.env.PROTECTED_PAYMENTS_ENABLED = 'false';
      try {
        mockPrismaService.commerce.findUnique.mockResolvedValue({
          userId: 'owner-1',
          settings: { requiresEscrowForCatalogOrders: true },
        });
        setupHappyPath();

        const result = await service.createOrder(
          baseDto() as any,
          REQUESTER_ID
        );

        expect(mockEscrowService.hold).not.toHaveBeenCalled();
        expect(result.data.escrowStatus ?? 'NONE').toBe('NONE');
      } finally {
        process.env.PROTECTED_PAYMENTS_ENABLED = 'true';
      }
    });

    it('rejects with BadRequestException (not the raw wallet error) when the buyer has insufficient funds', async () => {
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        userId: 'owner-1',
        settings: { requiresEscrowForCatalogOrders: true },
      });
      mockPrismaService.product.findMany.mockResolvedValue([baseProduct()]);
      (mockEscrowService.hold as jest.Mock).mockRejectedValue(
        new InsufficientEscrowFundsError('no funds')
      );

      await expect(
        service.createOrder(baseDto() as any, REQUESTER_ID)
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(mockPrismaService.catalogOrder.create).not.toHaveBeenCalled();
    });

    it('never creates an order for an anonymous buyer when the commerce requires escrow', async () => {
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        userId: 'owner-1',
        settings: { requiresEscrowForCatalogOrders: true },
      });
      mockPrismaService.product.findMany.mockResolvedValue([baseProduct()]);

      await expect(
        service.createOrder(baseDto() as any, undefined as any)
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(mockEscrowService.hold).not.toHaveBeenCalled();
    });

    it('refunds the escrow if the stock transaction fails after the hold already succeeded', async () => {
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        userId: 'owner-1',
        settings: { requiresEscrowForCatalogOrders: true },
      });
      mockPrismaService.product.findMany.mockResolvedValue([baseProduct()]);
      mockPrismaService.product.updateMany.mockResolvedValue({ count: 0 }); // stock insuficiente, detectado DESPUÉS del hold

      await expect(
        service.createOrder(baseDto() as any, REQUESTER_ID)
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(mockEscrowService.hold).toHaveBeenCalled();
      expect(mockEscrowService.refund).toHaveBeenCalledWith(
        expect.objectContaining({
          entityType: 'CATALOG_ORDER',
          payerId: REQUESTER_ID,
          amount: money(50),
        })
      );
    });

    it('adds the platform fee on top of the escrow amount when the fee payer is CLIENT', async () => {
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        userId: 'owner-1',
        settings: { requiresEscrowForCatalogOrders: true },
      });
      mockPlatformFeesService.resolveFeeConfig = jest
        .fn()
        .mockResolvedValue({ rate: 10, payer: 'CLIENT' });
      mockPlatformFeesService.calculateFee = jest
        .fn()
        .mockReturnValue({ feeAmount: 5 });
      setupHappyPath();

      const result = await service.createOrder(baseDto() as any, REQUESTER_ID);

      expect(mockEscrowService.hold).toHaveBeenCalledWith(
        expect.objectContaining({ deltaAmount: money(55) })
      );
      expect(result.data.escrowAmount).toEqual(money(55));
      expect(result.data.platformFeeRate).toBe(10);
    });
  });

  describe('updateOrderStatus — Pago Protegido (escrow)', () => {
    function baseOrder(overrides: Partial<any> = {}) {
      return {
        id: 'order-1',
        commerceId: COMMERCE_ID,
        status: 'PENDING',
        requesterId: REQUESTER_ID,
        escrowStatus: 'NONE',
        escrowAmount: null,
        ...overrides,
      };
    }

    beforeEach(() => {
      mockPrismaService.catalogOrder = {
        ...mockPrismaService.catalogOrder,
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      };
    });

    it('rejects any transition once the order is terminal (CLOSED/CANCELLED)', async () => {
      mockPrismaService.catalogOrder.findUnique.mockResolvedValue(
        baseOrder({ status: 'CANCELLED' })
      );

      await expect(
        service.updateOrderStatus('order-1', COMMERCE_ID, 'SEEN' as any)
      ).rejects.toThrow('No puedes cambiar el estado de un pedido CANCELLED');
    });

    it('rejects the commerce trying to set CLOSED directly (only the buyer can via confirmOrderCompletion)', async () => {
      mockPrismaService.catalogOrder.findUnique.mockResolvedValue(
        baseOrder({ status: 'CONTACTED' })
      );

      await expect(
        service.updateOrderStatus('order-1', COMMERCE_ID, 'CLOSED' as any)
      ).rejects.toThrow(
        'Solo el comprador puede confirmar la finalización de un pedido'
      );
    });

    it('refunds the held escrow when the commerce cancels the order', async () => {
      mockPrismaService.catalogOrder.findUnique.mockResolvedValue(
        baseOrder({
          status: 'CONTACTED',
          escrowStatus: 'HELD',
          escrowAmount: 50,
        })
      );
      mockPrismaService.catalogOrder.update.mockImplementation(
        ({ data }: any) => Promise.resolve({ ...data })
      );

      const result = await service.updateOrderStatus(
        'order-1',
        COMMERCE_ID,
        'CANCELLED' as any
      );

      expect(mockEscrowService.refund).toHaveBeenCalledWith({
        entityType: 'CATALOG_ORDER',
        entityId: 'order-1',
        payerId: REQUESTER_ID,
        amount: 50,
      });
      expect(result.data.escrowStatus).toBe('REFUNDED');
    });

    it('does not touch escrow when cancelling an order with no escrow retained', async () => {
      mockPrismaService.catalogOrder.findUnique.mockResolvedValue(
        baseOrder({ status: 'PENDING' })
      );
      mockPrismaService.catalogOrder.update.mockImplementation(
        ({ data }: any) => Promise.resolve({ ...data })
      );

      await service.updateOrderStatus(
        'order-1',
        COMMERCE_ID,
        'CANCELLED' as any
      );

      expect(mockEscrowService.refund).not.toHaveBeenCalled();
    });
  });

  describe('confirmOrderCompletion — Pago Protegido (escrow)', () => {
    function baseOrder(overrides: Partial<any> = {}) {
      return {
        id: 'order-1',
        commerceId: COMMERCE_ID,
        status: 'CONTACTED',
        requesterId: REQUESTER_ID,
        escrowStatus: 'NONE',
        escrowAmount: null,
        platformFeeRate: null,
        platformFeeAmount: null,
        ...overrides,
      };
    }

    beforeEach(() => {
      mockPrismaService.catalogOrder = {
        ...mockPrismaService.catalogOrder,
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      };
    });

    describe('sello de la tarjeta al completar el pedido', () => {
      const flush = () => new Promise((r) => setImmediate(r));
      const settings = {
        loyaltyEnabled: true,
        loyaltyStampsRequired: 5,
        loyaltyReward: 'Pan gratis',
      };
      function prepare(stamps: number, settingsOver: any = settings) {
        mockPrismaService.catalogOrder.findUnique.mockResolvedValue(
          baseOrder()
        );
        mockPrismaService.commerce.findUnique.mockResolvedValue({
          userId: 'owner-1',
          name: 'Panadería Ana',
          settings: settingsOver,
        });
        mockPrismaService.catalogOrder.update.mockImplementation(
          ({ data }: any) => Promise.resolve({ ...data })
        );
        mockPrismaService.catalogOrder.count.mockResolvedValue(stamps);
      }

      it('avisa el sello nuevo con el avance', async () => {
        prepare(3);
        await service.confirmOrderCompletion('order-1', REQUESTER_ID);
        await flush();
        expect(
          mockNotificationsService.notifyLoyaltyStamp
        ).toHaveBeenCalledWith(REQUESTER_ID, {
          storeName: 'Panadería Ana',
          stamps: 3,
          required: 5,
          reward: 'Pan gratis',
          complete: false,
        });
      });

      it('al completar la tarjeta avisa que el premio está listo', async () => {
        prepare(5);
        await service.confirmOrderCompletion('order-1', REQUESTER_ID);
        await flush();
        expect(
          mockNotificationsService.notifyLoyaltyStamp
        ).toHaveBeenCalledWith(
          REQUESTER_ID,
          expect.objectContaining({ stamps: 5, complete: true })
        );
      });

      it('sin programa no avisa, y si el aviso falla el pedido igual se cierra', async () => {
        prepare(3, { loyaltyEnabled: false, loyaltyReward: 'Pan' });
        await service.confirmOrderCompletion('order-1', REQUESTER_ID);
        await flush();
        expect(
          mockNotificationsService.notifyLoyaltyStamp
        ).not.toHaveBeenCalled();

        prepare(3);
        (
          mockNotificationsService.notifyLoyaltyStamp as jest.Mock
        ).mockRejectedValue(new Error('down'));
        await expect(
          service.confirmOrderCompletion('order-1', REQUESTER_ID)
        ).resolves.toBeDefined();
        await flush();
      });
    });

    it('withholds the buyer-paid fee from the release and records it as collected', async () => {
      mockPrismaService.catalogOrder.findUnique.mockResolvedValue(
        baseOrder({
          escrowStatus: 'HELD',
          escrowAmount: 55,
          platformFeeRate: 10,
          platformFeeAmount: 5,
        })
      );
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        userId: 'owner-1',
      });
      mockPrismaService.catalogOrder.update.mockImplementation(
        ({ data }: any) => Promise.resolve({ ...data })
      );

      const result = await service.confirmOrderCompletion(
        'order-1',
        REQUESTER_ID
      );

      // Antes se liberaban los 55 completos y la plataforma nunca cobraba
      // la comisión que pagó el comprador.
      expect(mockPlatformFeesService.chargeProviderFee).toHaveBeenCalledWith(
        'CATALOG_ORDER',
        'owner-1',
        5,
        'FEE-CATALOG-order-1',
        { catalogOrderId: 'order-1', payer: 'CLIENT' },
        { collected: true }
      );
      expect(mockEscrowService.release).toHaveBeenCalledWith(
        expect.objectContaining({ amount: money(50) })
      );
      expect(result.data.status).toBe('CLOSED');
      expect(result.data.escrowStatus).toBe('RELEASED');
    });

    it('charges the provider fee now and releases the net amount when the fee was not charged at creation', async () => {
      mockPrismaService.catalogOrder.findUnique.mockResolvedValue(
        baseOrder({ escrowStatus: 'HELD', escrowAmount: 100 })
      );
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        userId: 'owner-1',
      });
      mockPlatformFeesService.resolveFeeConfig = jest
        .fn()
        .mockResolvedValue({ rate: 8, payer: 'PROVIDER' });
      mockPlatformFeesService.calculateFee = jest
        .fn()
        .mockReturnValue({ feeAmount: 8 });
      mockPrismaService.catalogOrder.update.mockImplementation(
        ({ data }: any) => Promise.resolve({ ...data })
      );

      const result = await service.confirmOrderCompletion(
        'order-1',
        REQUESTER_ID
      );

      expect(mockPlatformFeesService.chargeProviderFee).toHaveBeenCalledWith(
        'CATALOG_ORDER',
        'owner-1',
        8,
        'FEE-CATALOG-order-1',
        { catalogOrderId: 'order-1' },
        // Retenida de la garantía: ya cobrada, no va al estado de cuenta.
        { collected: true }
      );
      expect(mockEscrowService.release).toHaveBeenCalledWith(
        expect.objectContaining({ amount: money(92) })
      );
      expect(result.data.platformFeeAmount).toBe(8);
    });

    it('without escrow, charges the commission to the commerce statement (PENDING)', async () => {
      mockPrismaService.catalogOrder.findUnique.mockResolvedValue(
        baseOrder({ totalEstimate: 40 })
      );
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        userId: 'owner-1',
      });
      mockPlatformFeesService.resolveFeeConfig = jest
        .fn()
        .mockResolvedValue({ rate: 10, payer: 'CLIENT' });
      mockPlatformFeesService.calculateFee = jest
        .fn()
        .mockReturnValue({ feeAmount: 4 });
      mockPrismaService.catalogOrder.update.mockImplementation(
        ({ data }: any) => Promise.resolve({ ...data })
      );

      const result = await service.confirmOrderCompletion(
        'order-1',
        REQUESTER_ID
      );

      // El comprador le pagó directo al comercio: la comisión, sea quien sea
      // el payer configurado, la debe el comercio en su estado de cuenta.
      expect(mockPlatformFeesService.chargeProviderFee).toHaveBeenCalledWith(
        'CATALOG_ORDER',
        'owner-1',
        4,
        'FEE-CATALOG-order-1',
        { catalogOrderId: 'order-1' },
        { collected: false }
      );
      expect(mockEscrowService.release).not.toHaveBeenCalled();
      expect(result.data.platformFeeAmount).toBe(4);
    });

    it('does not touch escrow when confirming an order with no escrow retained', async () => {
      mockPrismaService.catalogOrder.findUnique.mockResolvedValue(baseOrder());
      mockPrismaService.catalogOrder.update.mockImplementation(
        ({ data }: any) => Promise.resolve({ ...data })
      );

      await service.confirmOrderCompletion('order-1', REQUESTER_ID);

      expect(mockEscrowService.release).not.toHaveBeenCalled();
    });
  });

  describe('disputeOrder — Pago Protegido (escrow)', () => {
    function baseOrder(overrides: Partial<any> = {}) {
      return {
        id: 'order-1',
        commerceId: COMMERCE_ID,
        commerceName: 'Pastelería Ana',
        status: 'CONTACTED',
        requesterId: REQUESTER_ID,
        escrowStatus: 'HELD',
        escrowAmount: 100,
        ...overrides,
      };
    }

    beforeEach(() => {
      mockPrismaService.catalogOrder = {
        ...mockPrismaService.catalogOrder,
        findUnique: jest.fn(),
      };
    });

    it('rejects if the caller is neither the buyer nor the commerce owner', async () => {
      mockPrismaService.catalogOrder.findUnique.mockResolvedValue(baseOrder());
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        userId: 'owner-1',
      });

      await expect(
        service.disputeOrder('order-1', 'stranger', 'No llegó')
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(mockEscrowService.openDispute).not.toHaveBeenCalled();
    });

    it('rejects disputing an order that is not CONTACTED', async () => {
      mockPrismaService.catalogOrder.findUnique.mockResolvedValue(
        baseOrder({ status: 'PENDING' })
      );
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        userId: 'owner-1',
      });

      await expect(
        service.disputeOrder('order-1', REQUESTER_ID, 'No llegó')
      ).rejects.toThrow(
        'Solo se puede disputar un pedido en curso (contactado)'
      );
    });

    it('opens the dispute and notifies the commerce owner when the buyer disputes', async () => {
      mockPrismaService.catalogOrder.findUnique.mockResolvedValue(baseOrder());
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        userId: 'owner-1',
      });

      await service.disputeOrder('order-1', REQUESTER_ID, 'Llegó incompleto');

      expect(mockEscrowService.openDispute).toHaveBeenCalledWith({
        entityType: 'CATALOG_ORDER',
        entityId: 'order-1',
        raisedById: REQUESTER_ID,
        reason: 'Llegó incompleto',
      });
      expect(
        mockNotificationsService.notifyEscrowDisputeOpened
      ).toHaveBeenCalledWith('owner-1', 'Pastelería Ana');
    });

    it('notifies the buyer when the commerce owner disputes', async () => {
      mockPrismaService.catalogOrder.findUnique.mockResolvedValue(baseOrder());
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        userId: 'owner-1',
      });

      await service.disputeOrder(
        'order-1',
        'owner-1',
        'El comprador no confirma'
      );

      expect(
        mockNotificationsService.notifyEscrowDisputeOpened
      ).toHaveBeenCalledWith(REQUESTER_ID, 'Pastelería Ana');
    });
  });

  describe('getStoreBySlug', () => {
    function baseCommerce(overrides: Partial<any> = {}) {
      return {
        id: COMMERCE_ID,
        userId: 'owner-1',
        name: 'Pastelería Ana',
        isPublic: true,
        description: null,
        socialLinks: null,
        user: {
          isActive: true,
          phoneVerifiedAt: new Date('2026-01-01'),
          kycStatus: 'NONE',
          username: 'ana',
          avatar: null,
          coverImage: null,
          _count: { followers: 7 },
        },
        settings: null,
        _count: { products: 3 },
        ...overrides,
      };
    }

    it('lanza NotFoundException si el slug no existe', async () => {
      mockPrismaService.commerce.findUnique.mockResolvedValue(null);

      await expect(
        service.getStoreBySlug('inexistente')
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('lanza NotFoundException si la tienda está oculta (isPublic=false) y quien pide no es el dueño', async () => {
      mockPrismaService.commerce.findUnique.mockResolvedValue(
        baseCommerce({ isPublic: false })
      );

      await expect(
        service.getStoreBySlug('mi-tienda', 'otro-usuario')
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.getStoreBySlug('mi-tienda')).rejects.toBeInstanceOf(
        NotFoundException
      );
    });

    it('permite al dueño ver su propia tienda aunque esté oculta (isPublic=false)', async () => {
      mockPrismaService.commerce.findUnique.mockResolvedValue(
        baseCommerce({ isPublic: false })
      );

      const result = await service.getStoreBySlug('mi-tienda', 'owner-1');

      expect(result.data.name).toBe('Pastelería Ana');
      expect(result.data.productCount).toBe(3);
    });

    it('devuelve la tienda pública normalmente y no filtra el userId interno', async () => {
      mockPrismaService.commerce.findUnique.mockResolvedValue(baseCommerce());

      const result = await service.getStoreBySlug('mi-tienda');

      expect(result.data.productCount).toBe(3);
      expect((result.data as any).userId).toBeUndefined();
    });

    it('devuelve cuántos siguen la tienda y si el visitante ya la sigue', async () => {
      mockPrismaService.commerce.findUnique.mockResolvedValue(baseCommerce());

      const anon = await service.getStoreBySlug('mi-tienda');
      expect(anon.data.followersCount).toBe(7);
      expect(anon.data.isFollowing).toBe(false);
      expect(mockPrismaService.follow.findUnique).not.toHaveBeenCalled();

      mockPrismaService.follow.findUnique.mockResolvedValue({ id: 'f1' });
      const follower = await service.getStoreBySlug('mi-tienda', 'visitante-1');
      expect(follower.data.isFollowing).toBe(true);
      expect(
        mockPrismaService.follow.findUnique.mock.calls[0][0].where
      ).toEqual({
        followerId_followingId: {
          followerId: 'visitante-1',
          followingId: 'owner-1',
        },
      });
    });

    it('el dueño no "sigue" su propia tienda ni se consulta', async () => {
      mockPrismaService.commerce.findUnique.mockResolvedValue(baseCommerce());
      mockPrismaService.follow.findUnique.mockClear();

      const res = await service.getStoreBySlug('mi-tienda', 'owner-1');

      expect(res.data.isFollowing).toBe(false);
      expect(mockPrismaService.follow.findUnique).not.toHaveBeenCalled();
    });

    it('la tienda enlaza al perfil solo por username (una sola dirección de perfil)', async () => {
      mockPrismaService.commerce.findUnique.mockResolvedValue(baseCommerce());

      const result = await service.getStoreBySlug('mi-tienda');

      expect(result.data).not.toHaveProperty('professionalSlug');
      expect((result.data as any).user).toEqual({
        username: 'ana',
        avatar: null,
        coverImage: null,
      });
    });
  });

  describe('búsqueda por varias palabras y relevancia', () => {
    it('cada palabra debe aparecer en algún campo (AND de ORs)', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([]);
      mockPrismaService.product.count = jest.fn().mockResolvedValue(0);
      mockPrismaService.product.findMany.mockClear();
      await service.getProducts({
        page: 1,
        limit: 10,
        search: 'arepa queso',
        sort: 'price_asc',
      } as any);
      const where = mockPrismaService.product.findMany.mock.calls[0][0].where;
      expect(where.AND).toHaveLength(2);
      expect(where.AND[0].OR[0]).toEqual({
        name: { contains: 'arepa', mode: 'insensitive' },
      });
    });

    it('con texto y relevancia ordena por puntaje, no por fecha', async () => {
      mockPrismaService.product.count = jest.fn().mockResolvedValue(2);
      mockPrismaService.product.findMany.mockReset();
      mockPrismaService.product.findMany
        .mockResolvedValueOnce([
          {
            id: 'p-desc',
            name: 'Desayuno',
            description: 'con arepa',
            tags: [],
            salesCount: 0,
            createdAt: new Date('2026-12-01'),
            category: { name: 'Comida' },
            commerce: { name: 'Tienda' },
          },
          {
            id: 'p-name',
            name: 'Arepa reina',
            description: null,
            tags: [],
            salesCount: 0,
            createdAt: new Date('2026-01-01'),
            category: { name: 'Comida' },
            commerce: { name: 'Tienda' },
          },
        ])
        .mockResolvedValueOnce([
          {
            id: 'p-desc',
            commerce: { user: { reviewsReceived: [] } },
          },
          {
            id: 'p-name',
            commerce: { user: { reviewsReceived: [] } },
          },
        ]);

      const result = await service.getProducts({
        page: 1,
        limit: 10,
        search: 'arepa',
        sort: 'relevance',
      } as any);

      expect(result.data.map((p: any) => p.id)).toEqual(['p-name', 'p-desc']);
      expect(result.total).toBe(2);
    });
  });

  describe('tipo de compra (comida preparada / mercado)', () => {
    beforeEach(() => {
      mockPrismaService.product.findMany.mockReset();
      mockPrismaService.product.findMany.mockResolvedValue([]);
      mockPrismaService.product.count = jest.fn().mockResolvedValue(0);
    });

    it('prepared filtra productos con tiempo de preparación', async () => {
      await service.getProducts({
        page: 1,
        limit: 10,
        kind: 'prepared',
      } as any);
      const where = mockPrismaService.product.findMany.mock.calls[0][0].where;
      expect(where.preparationTime).toEqual({ not: null });
    });

    it('grocery filtra productos sin tiempo de preparación', async () => {
      await service.getProducts({ page: 1, limit: 10, kind: 'grocery' } as any);
      const where = mockPrismaService.product.findMany.mock.calls[0][0].where;
      expect(where.preparationTime).toBeNull();
    });

    it('la vitrina de una tienda sin orden explícito usa el orden manual del dueño', async () => {
      await service.getProducts({
        page: 1,
        limit: 10,
        commerceId: 'c1',
      } as any);
      const orderBy =
        mockPrismaService.product.findMany.mock.calls[0][0].orderBy;
      expect(orderBy).toEqual([
        { category: { sortOrder: 'asc' } },
        { sortOrder: 'asc' },
        { name: 'asc' },
      ]);
    });

    it('la búsqueda general sin tienda sigue ordenando por novedades', async () => {
      await service.getProducts({ page: 1, limit: 10 } as any);
      const orderBy =
        mockPrismaService.product.findMany.mock.calls[0][0].orderBy;
      expect(orderBy).toEqual({ createdAt: 'desc' });
    });

    it('en una tienda, "newest" explícito sigue siendo novedades', async () => {
      await service.getProducts({
        page: 1,
        limit: 10,
        commerceId: 'c1',
        sort: 'newest',
      } as any);
      const orderBy =
        mockPrismaService.product.findMany.mock.calls[0][0].orderBy;
      expect(orderBy).toEqual({ createdAt: 'desc' });
    });

    it('sin kind no restringe por tiempo de preparación', async () => {
      await service.getProducts({ page: 1, limit: 10 } as any);
      const where = mockPrismaService.product.findMany.mock.calls[0][0].where;
      expect(where).not.toHaveProperty('preparationTime');
    });

    it('getCategories unifica categorías con el mismo nombre y suma sus conteos', async () => {
      mockPrismaService.category = {
        findMany: jest.fn().mockResolvedValue([
          { id: 'c1', name: 'Bebidas', color: '#111', _count: { products: 3 } },
          {
            id: 'c2',
            name: 'bebidas ',
            color: '#222',
            _count: { products: 2 },
          },
          { id: 'c3', name: 'Platos', color: '#333', _count: { products: 4 } },
        ]),
      };
      const res = await service.getCategories();
      expect(res.data).toHaveLength(2);
      expect(res.data[0]).toMatchObject({ name: 'Bebidas', productCount: 5 });
    });

    it('getCategories con commerceId solo cuenta los productos de esa tienda', async () => {
      const findMany = jest.fn().mockResolvedValue([]);
      mockPrismaService.category = { findMany };
      await service.getCategories(undefined, 'com-1');
      const args = findMany.mock.calls[0][0];
      expect(args.where.products.some.commerceId).toBe('com-1');
      expect(args.select._count.select.products.where.commerceId).toBe('com-1');
    });

    it('getKindCounts devuelve preparados, mercado y total', async () => {
      mockPrismaService.product.count = jest
        .fn()
        .mockResolvedValueOnce(7)
        .mockResolvedValueOnce(19);
      const res = await service.getKindCounts();
      expect(res.data).toEqual({ prepared: 7, grocery: 19, all: 26 });
    });
  });

  describe('ramo del comercio (comida, bodega, ferretería…)', () => {
    beforeEach(() => {
      mockPrismaService.product.findMany.mockReset();
      mockPrismaService.product.findMany.mockResolvedValue([]);
      mockPrismaService.product.count = jest.fn().mockResolvedValue(0);
    });

    it('sector filtra por el ramo del comercio sin perder el filtro público', async () => {
      await service.getProducts({
        page: 1,
        limit: 10,
        sector: 'HARDWARE',
      } as any);
      const where = mockPrismaService.product.findMany.mock.calls[0][0].where;
      expect(where.commerce).toMatchObject({
        sector: 'HARDWARE',
        user: { isActive: true },
        isPublic: true,
      });
    });

    it('sin sector no restringe por ramo', async () => {
      await service.getProducts({ page: 1, limit: 10 } as any);
      const where = mockPrismaService.product.findMany.mock.calls[0][0].where;
      expect(where.commerce).not.toHaveProperty('sector');
    });

    it('getCategories solo cuenta las categorías de ese ramo', async () => {
      const findMany = jest.fn().mockResolvedValue([]);
      mockPrismaService.category = { findMany };
      await service.getCategories(
        undefined,
        undefined,
        undefined,
        'HARDWARE' as any
      );
      const args = findMany.mock.calls[0][0];
      expect(args.where.products.some.commerce.sector).toBe('HARDWARE');
      expect(args.select._count.select.products.where.commerce.sector).toBe(
        'HARDWARE'
      );
    });

    it('getSectorCounts cuenta por ramo y suma el total', async () => {
      const counts: Record<string, number> = {
        FOOD: 13,
        GROCERY: 5,
        HARDWARE: 8,
        PHARMACY: 0,
        AGRO: 2,
        HOME_FASHION: 1,
        OTHER: 0,
      };
      mockPrismaService.product.count = jest
        .fn()
        .mockImplementation(({ where }: any) =>
          Promise.resolve(counts[where.commerce.sector])
        );
      const res = await service.getSectorCounts();
      expect(res.data).toEqual({ ...counts, all: 29 });
    });
  });

  describe('cuentas suspendidas no aparecen en el catálogo público', () => {
    const OWNER_ACTIVE = {
      commerce: { user: { isActive: true }, isPublic: true },
    };

    it('los productos listados son solo los de cuentas activas', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([]);
      mockPrismaService.product.count = jest.fn().mockResolvedValue(0);
      await service.getProducts({ page: 1, limit: 10 } as any);
      const where = mockPrismaService.product.findMany.mock.calls[0][0].where;
      expect(where).toEqual(expect.objectContaining(OWNER_ACTIVE));
    });

    it('el detalle de un producto de una cuenta suspendida da no encontrado', async () => {
      mockPrismaService.product.findFirst = jest.fn().mockResolvedValue(null);
      await service.getProduct('product-1').catch(() => undefined);
      expect(mockPrismaService.product.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining(OWNER_ACTIVE),
        })
      );
    });

    it('una tienda oculta no vende por el catálogo: ni listado ni detalle', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([]);
      mockPrismaService.product.count = jest.fn().mockResolvedValue(0);
      mockPrismaService.product.findMany.mockClear();
      await service.getProducts({
        page: 1,
        limit: 10,
        commerceId: COMMERCE_ID,
      } as any);
      const where = mockPrismaService.product.findMany.mock.calls[0][0].where;
      expect(where.commerce).toEqual({
        user: { isActive: true },
        isPublic: true,
      });
    });

    it('el dueño sí ve su propia tienda oculta (vista previa)', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([]);
      mockPrismaService.product.count = jest.fn().mockResolvedValue(0);
      mockPrismaService.product.findMany.mockClear();
      await service.getProducts({ page: 1, limit: 10 } as any, 'owner-1');
      const where = mockPrismaService.product.findMany.mock.calls[0][0].where;
      expect(where.commerce).toEqual({
        user: { isActive: true },
        OR: [{ isPublic: true }, { userId: 'owner-1' }],
      });
    });

    it('buscar por ciudad conserva el filtro público (antes lo reemplazaba)', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([]);
      mockPrismaService.product.count = jest.fn().mockResolvedValue(1);
      mockPrismaService.product.findMany.mockClear();
      await service.getProducts({
        page: 1,
        limit: 10,
        city: 'Barquisimeto',
      } as any);
      const where = mockPrismaService.product.findMany.mock.calls[0][0].where;
      expect(JSON.stringify(where.commerce)).toContain('"isActive":true');
      expect(JSON.stringify(where.commerce)).toContain('"isPublic":true');
      expect(JSON.stringify(where.commerce)).toContain('Barquisimeto');
    });

    it('la tienda pública de una cuenta suspendida no existe para nadie', async () => {
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        id: COMMERCE_ID,
        userId: 'owner-1',
        name: 'Pastelería Ana',
        isPublic: true,
        settings: null,
        _count: { products: 3 },
        user: { isActive: false, username: 'ana' },
      });
      await expect(
        service.getStoreBySlug('mi-tienda', 'owner-1')
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    describe('getReorderSuggestions', () => {
      it('solo ofrece tiendas activas y no entrega slug de tiendas no públicas', async () => {
        mockPrismaService.catalogOrder = {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'o1',
              commerceId: 'activa',
              createdAt: new Date('2026-12-10'),
              status: 'CLOSED',
              items: [{ productName: 'Pan', quantity: 2 }],
            },
            {
              id: 'o2',
              commerceId: 'suspendida',
              createdAt: new Date('2026-12-09'),
              status: 'CLOSED',
              items: [{ productName: 'Queso', quantity: 1 }],
            },
          ]),
        };
        mockPrismaService.commerce.findMany = jest.fn().mockResolvedValue([
          {
            id: 'activa',
            name: 'Panadería',
            slug: 'panaderia',
            isPublic: false,
            storeLogo: null,
            businessHours: null,
          },
        ]);

        const res = await service.getReorderSuggestions('buyer-1');

        expect(mockPrismaService.catalogOrder.findMany).toHaveBeenCalledWith(
          expect.objectContaining({ where: { requesterId: 'buyer-1' } })
        );
        expect(mockPrismaService.commerce.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({ user: { isActive: true } }),
          })
        );
        expect(res.data.map((d: any) => d.commerceId)).toEqual(['activa']);
        expect(res.data[0].slug).toBeNull();
        expect(res.data[0].commerceName).toBe('Panadería');
      });

      it('sin pedidos anteriores no consulta tiendas', async () => {
        mockPrismaService.catalogOrder = {
          findMany: jest.fn().mockResolvedValue([]),
        };
        mockPrismaService.commerce.findMany = jest.fn();
        const res = await service.getReorderSuggestions('buyer-1');
        expect(res.data).toEqual([]);
        expect(mockPrismaService.commerce.findMany).not.toHaveBeenCalled();
      });
    });

    describe('getNearbyCommerces', () => {
      const store = (id: string, extra: Partial<any> = {}) => ({
        id,
        name: id,
        slug: id,
        isPublic: true,
        type: 'Bodega',
        storeLogo: null,
        avgRating: 4.5,
        reviewsCount: 3,
        latitude: null,
        longitude: null,
        businessHours: null,
        createdAt: new Date('2026-01-01'),
        settings: null,
        _count: { products: 4 },
        ...extra,
      });

      it('ordena por cercanía, redondea la distancia a 100 m y no expone coordenadas', async () => {
        mockPrismaService.commerce.findMany = jest
          .fn()
          .mockResolvedValue([
            store('lejos', { latitude: 10.5, longitude: -66.9 }),
            store('cerca', { latitude: 10.0, longitude: -66.0003 }),
          ]);
        mockPrismaService.user = {
          findUnique: jest
            .fn()
            .mockResolvedValue({ latitude: 10.0, longitude: -66.0 }),
        };

        const res = await service.getNearbyCommerces('buyer-1');

        expect(res.located).toBe(true);
        expect(res.data.map((c: any) => c.id)).toEqual(['cerca', 'lejos']);
        expect(res.data[0].distanceMeters % 100).toBe(0);
        expect(res.data[0].distanceMeters).toBeLessThan(200);
        for (const c of res.data) {
          expect(c).not.toHaveProperty('latitude');
          expect(c).not.toHaveProperty('longitude');
        }
      });

      it('sin ubicación del comprador no inventa distancias', async () => {
        mockPrismaService.commerce.findMany = jest
          .fn()
          .mockResolvedValue([store('a', { latitude: 10, longitude: -66 })]);

        const res = await service.getNearbyCommerces(undefined);

        expect(res.located).toBe(false);
        expect(res.data[0].distanceMeters).toBeNull();
      });

      it('la tienda no pública no entrega su slug y el límite se acota a 12', async () => {
        mockPrismaService.commerce.findMany = jest
          .fn()
          .mockResolvedValue([store('a', { isPublic: false })]);
        const res = await service.getNearbyCommerces(
          undefined,
          undefined,
          undefined,
          999
        );
        expect(res.data[0].slug).toBeNull();
        expect(res.data.length).toBeLessThanOrEqual(12);
      });
    });

    it('el listado de comercios solo incluye cuentas activas', async () => {
      mockPrismaService.commerce.findMany = jest.fn().mockResolvedValue([]);
      await service.getCommerces();
      expect(mockPrismaService.commerce.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ user: { isActive: true } }),
        })
      );
    });
  });
});

describe('CatalogService.getSitemapEntries', () => {
  it('solo pide tiendas publicadas de cuentas activas y devuelve tiendas y perfiles', async () => {
    const prisma: any = {
      commerce: {
        findMany: jest.fn().mockResolvedValue([
          {
            slug: 'luz',
            updatedAt: new Date('2026-12-01'),
            user: { username: 'luz', updatedAt: new Date('2026-12-02') },
          },
          {
            slug: 'sin-perfil',
            updatedAt: new Date('2026-11-01'),
            user: { username: null, updatedAt: new Date('2026-11-01') },
          },
        ]),
      },
      product: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'p1',
            updatedAt: new Date('2026-12-03'),
            commerce: { slug: 'luz' },
          },
        ]),
      },
      service: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 's1', updatedAt: new Date('2026-12-04') }]),
      },
    };
    const service = new CatalogService(
      prisma,
      {} as any,
      {} as any,
      {} as any,
      {
        cancelForCatalogOrder: jest
          .fn()
          .mockResolvedValue({ cancelled: false }),
      } as any
    );

    const res = await service.getSitemapEntries();
    expect(prisma.service.findMany.mock.calls[0][0].where).toEqual({
      status: 'ACTIVE',
      user: { isActive: true },
    });
    expect(res.services.map((x) => x.id)).toEqual(['s1']);

    expect(prisma.commerce.findMany.mock.calls[0][0].where).toEqual({
      slug: { not: null },
      isPublic: true,
      user: { isActive: true },
    });
    expect(prisma.commerce.findMany.mock.calls[0][0].take).toBe(5000);
    expect(res.stores.map((s) => s.slug)).toEqual(['luz', 'sin-perfil']);
    // Solo productos que un visitante anónimo puede ver y comprar.
    const productWhere = prisma.product.findMany.mock.calls[0][0].where;
    expect(productWhere.status).toBe('AVAILABLE');
    expect(productWhere.forSale).toBe(true);
    expect(productWhere.commerce.isPublic).toBe(true);
    expect(res.products).toEqual([
      { id: 'p1', slug: 'luz', updatedAt: new Date('2026-12-03') },
    ]);
    expect(res.profiles).toEqual([
      { username: 'luz', updatedAt: new Date('2026-12-02') },
    ]);
  });
});

describe('CatalogService — mismo producto en otras tiendas', () => {
  const store = (id: string) => ({
    id,
    name: `Tienda ${id}`,
    slug: `tienda-${id}`,
    city: 'Caracas',
    avgRating: 4.5,
    reviewsCount: 3,
    businessHours: null,
    settings: null,
  });
  const offer = (
    id: string,
    commerceId: string,
    price: number,
    over: Record<string, unknown> = {}
  ) => ({
    id,
    name: 'Harina PAN',
    brand: 'PAN',
    unit: 'kg',
    price,
    image: null,
    preparationTime: null,
    isBundle: false,
    commerce: store(commerceId),
    ...over,
  });
  const own = {
    name: 'Harina PAN',
    brand: 'pan',
    unit: 'kg',
    preparationTime: null,
    isBundle: false,
    commerceId: 'A',
  };

  let prisma: any;
  let service: CatalogService;
  beforeEach(() => {
    prisma = { product: { findFirst: jest.fn(), findMany: jest.fn() } };
    service = new CatalogService(
      prisma,
      {} as any,
      {} as any,
      {} as any,
      {
        cancelForCatalogOrder: jest
          .fn()
          .mockResolvedValue({ cancelled: false }),
      } as any
    );
  });

  it('getProductOffers: otras tiendas, la más barata de cada una, ordenadas por precio', async () => {
    prisma.product.findFirst.mockResolvedValue(own);
    prisma.product.findMany.mockResolvedValue([
      offer('p-a', 'A', 1), // la propia tienda: se excluye
      offer('p-b1', 'B', 3),
      offer('p-b2', 'B', 2.5), // B tiene dos: gana la más barata
      offer('p-c', 'C', 2),
      offer('p-d', 'D', 1.5, { brand: 'Otra' }), // otra marca: no es el mismo
      offer('p-e', 'E', 1.2, { unit: 'g' }), // otra unidad: no es el mismo
    ]);

    const res = await service.getProductOffers('p-own');

    expect(res.data.map((o) => o.productId)).toEqual(['p-c', 'p-b2']);
    expect(res.data[0].commerce).toMatchObject({
      slug: 'tienda-C',
      openNow: null,
    });
    const where = prisma.product.findMany.mock.calls[0][0].where;
    expect(where.preparationTime).toBeNull();
    expect(where.isBundle).toBe(false);
    expect(where.status).toBe(ProductStatus.AVAILABLE);
  });

  it('getProductOffers: comida preparada no se compara y no consulta', async () => {
    prisma.product.findFirst.mockResolvedValue({ ...own, preparationTime: 15 });
    const res = await service.getProductOffers('p-own');
    expect(res.data).toEqual([]);
    expect(prisma.product.findMany).not.toHaveBeenCalled();
  });

  it('getProductOffers: producto inexistente o no público → 404', async () => {
    prisma.product.findFirst.mockResolvedValue(null);
    await expect(service.getProductOffers('x')).rejects.toBeInstanceOf(
      NotFoundException
    );
  });

  it('getProducts: añade offers {count, minPrice} solo a productos de mercado con competencia', async () => {
    const grocery = {
      id: 'p-own',
      name: 'Harina PAN',
      brand: 'PAN',
      unit: 'kg',
      price: 3,
      preparationTime: null,
      isBundle: false,
      commerce: { id: 'A', user: { reviewsReceived: [] } },
    };
    const prepared = {
      ...grocery,
      id: 'p-pizza',
      name: 'Pizza',
      preparationTime: 20,
      commerce: { id: 'A', user: { reviewsReceived: [] } },
    };
    // 1ª consulta: la búsqueda; 2ª: candidatos de otras tiendas
    prisma.product.findMany
      .mockResolvedValueOnce([grocery, prepared])
      .mockResolvedValueOnce([offer('p-b', 'B', 2), offer('p-c', 'C', 2.8)]);
    prisma.product.count = jest.fn().mockResolvedValue(2);

    const res: any = await service.getProducts({} as any);

    const g = res.data.find((p: any) => p.id === 'p-own');
    const pz = res.data.find((p: any) => p.id === 'p-pizza');
    expect(g.offers).toEqual({ count: 2, minPrice: 2 });
    expect(pz.offers).toBeUndefined();
  });

  it('getProducts: si falla el cálculo de ofertas la búsqueda no se rompe', async () => {
    const grocery = {
      id: 'p-own',
      name: 'Harina PAN',
      brand: 'PAN',
      unit: 'kg',
      price: 3,
      preparationTime: null,
      isBundle: false,
      commerce: { id: 'A', user: { reviewsReceived: [] } },
    };
    prisma.product.findMany
      .mockResolvedValueOnce([grocery])
      .mockRejectedValueOnce(new Error('db'));
    prisma.product.count = jest.fn().mockResolvedValue(1);

    const res: any = await service.getProducts({} as any);

    expect(res.data).toHaveLength(1);
    expect(res.data[0].offers).toBeUndefined();
  });
});

describe('CatalogService.recordStoreView', () => {
  const commerce = {
    id: 'c1',
    userId: 'owner',
    isPublic: true,
    user: { isActive: true },
  };
  function build(over: any = {}) {
    const prisma: any = {
      commerce: {
        findUnique: jest.fn().mockResolvedValue(over.commerce ?? commerce),
      },
      product: {
        findFirst: jest.fn().mockResolvedValue(over.product ?? { id: 'p1' }),
      },
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    return {
      prisma,
      service: new CatalogService(
        prisma,
        {} as any,
        {} as any,
        {} as any,
        {
          cancelForCatalogOrder: jest
            .fn()
            .mockResolvedValue({ cancelled: false }),
        } as any
      ),
    };
  }

  it('suma una visita de tienda', async () => {
    const { prisma, service } = build();
    await service.recordStoreView('Luz');
    expect(prisma.commerce.findUnique.mock.calls[0][0].where).toEqual({
      slug: 'luz',
    });
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    expect(prisma.product.findFirst).not.toHaveBeenCalled();
  });

  it('suma una visita de producto solo si es de esa tienda', async () => {
    const ok = build();
    await ok.service.recordStoreView('luz', 'p1');
    expect(ok.prisma.product.findFirst.mock.calls[0][0].where).toEqual({
      id: 'p1',
      commerceId: 'c1',
    });
    // contador de la tienda + contador del propio producto
    expect(ok.prisma.$executeRaw).toHaveBeenCalledTimes(2);

    const foreign = build({ product: null });
    foreign.prisma.product.findFirst.mockResolvedValue(null);
    await foreign.service.recordStoreView('luz', 'otro');
    expect(foreign.prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it('no cuenta al dueño, ni tiendas ocultas, ni cuentas inactivas, ni slugs inexistentes', async () => {
    const owner = build();
    await owner.service.recordStoreView('luz', undefined, 'owner');
    expect(owner.prisma.$executeRaw).not.toHaveBeenCalled();

    const hidden = build({ commerce: { ...commerce, isPublic: false } });
    await hidden.service.recordStoreView('luz');
    expect(hidden.prisma.$executeRaw).not.toHaveBeenCalled();

    const inactive = build({
      commerce: { ...commerce, user: { isActive: false } },
    });
    await inactive.service.recordStoreView('luz');
    expect(inactive.prisma.$executeRaw).not.toHaveBeenCalled();

    const missing = build();
    missing.prisma.commerce.findUnique.mockResolvedValue(null);
    await missing.service.recordStoreView('nada');
    expect(missing.prisma.$executeRaw).not.toHaveBeenCalled();
  });
});

describe('CatalogService.getStoreStats', () => {
  const dayAgo = (n: number) =>
    (
      new CatalogService(
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {
          cancelForCatalogOrder: jest
            .fn()
            .mockResolvedValue({ cancelled: false }),
        } as any
      ) as any
    ).storeDay(new Date(Date.now() - n * 86400000));
  const at = (n: number) => new Date(`${dayAgo(n)}T00:00:00Z`);

  function build(over: any = {}) {
    const prisma: any = {
      storeDailyStat: {
        findMany: jest.fn().mockResolvedValue(over.stats ?? []),
      },
      catalogOrder: {
        findMany: jest.fn().mockResolvedValue(over.orders ?? []),
      },
      productDailyView: {
        groupBy: jest.fn().mockResolvedValue(over.viewed ?? []),
      },
      catalogOrderItem: {
        groupBy: jest.fn().mockResolvedValue(over.sold ?? []),
      },
      product: { findMany: jest.fn().mockResolvedValue(over.products ?? []) },
    };
    return {
      prisma,
      service: new CatalogService(
        prisma,
        {} as any,
        {} as any,
        {} as any,
        {
          cancelForCatalogOrder: jest
            .fn()
            .mockResolvedValue({ cancelled: false }),
        } as any
      ),
    };
  }

  it('devuelve una serie continua con ceros, pedidos por día y los totales', async () => {
    const { service } = build({
      stats: [{ day: at(0), storeViews: 5, productViews: 2 }],
      orders: [{ createdAt: new Date() }, { createdAt: new Date() }],
    });
    const { data } = await service.getStoreStats('c1', 7);
    expect(data.series).toHaveLength(7);
    expect(data.series[6]).toEqual({
      day: dayAgo(0),
      storeViews: 5,
      productViews: 2,
      orders: 2,
    });
    expect(data.series[0].storeViews).toBe(0);
    expect(data.totals).toEqual({ storeViews: 5, productViews: 2, orders: 2 });
    expect(data.conversionPct).toBe(40);
  });

  it('compara con el periodo anterior de igual largo', async () => {
    const { service } = build({
      stats: [
        { day: at(0), storeViews: 10, productViews: 4 },
        { day: at(8), storeViews: 6, productViews: 1 }, // 7 días: periodo anterior
        { day: at(30), storeViews: 99, productViews: 99 }, // fuera de ambos
      ],
      orders: [{ createdAt: new Date() }, { createdAt: at(9) }],
    });
    const { data } = await service.getStoreStats('c1', 7);
    expect(data.totals.storeViews).toBe(10);
    expect(data.previous).toEqual({
      storeViews: 6,
      productViews: 1,
      orders: 1,
    });
  });

  it('sin visitas no hay tasa de conversión', async () => {
    const { service } = build();
    expect(
      (await service.getStoreStats('c1', 7)).data.conversionPct
    ).toBeNull();
  });

  it('no cuenta pedidos cancelados y consulta solo este comercio', async () => {
    const { prisma, service } = build();
    await service.getStoreStats('c1', 7);
    const where = prisma.catalogOrder.findMany.mock.calls[0][0].where;
    expect(where.commerceId).toBe('c1');
    expect(where.status).toEqual({ not: 'CANCELLED' });
    expect(
      prisma.productDailyView.groupBy.mock.calls[0][0].where.product
    ).toEqual({ commerceId: 'c1' });
  });

  it('arma los rankings con nombres y omite productos borrados', async () => {
    const { service } = build({
      viewed: [
        { productId: 'p1', _sum: { views: 9 } },
        { productId: 'gone', _sum: { views: 4 } },
      ],
      sold: [{ productId: 'p2', _sum: { quantity: 3 } }],
      products: [
        { id: 'p1', name: 'Arepa' },
        { id: 'p2', name: 'Empanada' },
      ],
    });
    const { data } = await service.getStoreStats('c1', 30);
    expect(data.topViewed).toEqual([
      { productId: 'p1', name: 'Arepa', count: 9 },
    ]);
    expect(data.topSold).toEqual([
      { productId: 'p2', name: 'Empanada', count: 3 },
    ]);
  });

  it('limita el rango a 1–90 días', async () => {
    const { service } = build();
    expect((await service.getStoreStats('c1', 9999)).data.series).toHaveLength(
      90
    );
    expect((await service.getStoreStats('c1', -5)).data.series).toHaveLength(1);
  });
});

describe('CatalogService — filtro "abierto ahora"', () => {
  const alwaysOpen = {
    timezone: 'America/Caracas',
    days: Object.fromEntries(
      ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [
        d,
        [{ open: '00:00', close: '23:59' }],
      ])
    ),
  };
  const alwaysClosed = { timezone: 'America/Caracas', days: {} };

  let prisma: any;
  let service: CatalogService;
  beforeEach(() => {
    prisma = {
      product: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      commerce: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'abierta', businessHours: alwaysOpen },
          { id: 'cerrada', businessHours: alwaysClosed },
        ]),
      },
    };
    service = new CatalogService(
      prisma,
      {} as any,
      {} as any,
      {} as any,
      {
        cancelForCatalogOrder: jest
          .fn()
          .mockResolvedValue({ cancelled: false }),
      } as any
    );
  });

  it('con openNow solo busca productos de las tiendas abiertas', async () => {
    await service.getProducts({ openNow: true, page: 1, limit: 20 } as any);
    const where = prisma.product.findMany.mock.calls[0][0].where;
    expect(where.commerceId).toEqual({ in: ['abierta'] });
  });

  it('sin openNow no consulta horarios ni restringe por tienda', async () => {
    await service.getProducts({ page: 1, limit: 20 } as any);
    expect(prisma.commerce.findMany).not.toHaveBeenCalled();
    expect(prisma.product.findMany.mock.calls[0][0].where.commerceId).toBe(
      undefined
    );
  });
});

describe('CatalogService — orden "más rápido" y "más cerca"', () => {
  const cand = (id: string, prep: number, lat: number | null) => ({
    id,
    createdAt: new Date('2026-12-01'),
    commerce: {
      businessHours: null,
      latitude: lat,
      longitude: lat === null ? null : -66.9,
      settings: { avgPrepTime: prep, avgDeliveryTime: 10 },
    },
  });
  let prisma: any;
  let service: CatalogService;
  beforeEach(() => {
    prisma = {
      product: {
        findMany: jest.fn(),
        count: jest.fn().mockResolvedValue(3),
      },
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ latitude: 10.5, longitude: -66.9 }),
      },
    };
    service = new CatalogService(
      prisma,
      {} as any,
      {} as any,
      {} as any,
      {
        cancelForCatalogOrder: jest
          .fn()
          .mockResolvedValue({ cancelled: false }),
      } as any
    );
    prisma.product.findMany.mockImplementation(async (args: any) => {
      if (args.take) {
        return [
          cand('lento', 40, 11.5),
          cand('rapido', 5, 10.9),
          cand('medio', 20, 10.51),
        ];
      }
      return args.where.id.in.map((id: string) => ({
        id,
        price: 1,
        commerce: { user: { reviewsReceived: [] } },
      }));
    });
  });

  it('fastest ordena por preparación + entrega', async () => {
    const res: any = await service.getProducts({
      sort: 'fastest',
      page: 1,
      limit: 20,
    } as any);
    expect(res.data.map((p: any) => p.id)).toEqual([
      'rapido',
      'medio',
      'lento',
    ]);
  });

  it('nearest ordena por distancia al comprador', async () => {
    const res: any = await service.getProducts(
      { sort: 'nearest', page: 1, limit: 20 } as any,
      'u1'
    );
    expect(res.data.map((p: any) => p.id)).toEqual([
      'medio',
      'rapido',
      'lento',
    ]);
    expect(prisma.user.findUnique).toHaveBeenCalled();
  });
});

describe('CatalogService — mismo producto por código de barras', () => {
  const store = (id: string) => ({
    id,
    name: `Tienda ${id}`,
    slug: `tienda-${id}`,
    city: 'Caracas',
    avgRating: 4,
    reviewsCount: 1,
    businessHours: null,
    settings: null,
  });
  it('encuentra la oferta de otra tienda con el mismo GTIN aunque el nombre difiera', async () => {
    const prisma: any = {
      product: {
        findFirst: jest.fn().mockResolvedValue({
          name: 'Harina de maíz precocida',
          brand: 'PAN',
          gtin: '4006381333931',
          unit: 'kg',
          preparationTime: null,
          isBundle: false,
          commerceId: 'A',
        }),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'p2',
            name: 'Harina PAN 1kg',
            brand: null,
            gtin: '04006381333931',
            unit: 'unidad',
            price: 3,
            image: null,
            preparationTime: null,
            isBundle: false,
            commerce: store('B'),
          },
        ]),
      },
    };
    const service = new CatalogService(
      prisma,
      {} as any,
      {} as any,
      {} as any,
      {
        cancelForCatalogOrder: jest
          .fn()
          .mockResolvedValue({ cancelled: false }),
      } as any
    );
    const res = await service.getProductOffers('p1');
    expect(res.data.map((o: any) => o.productId)).toEqual(['p2']);
    const where = prisma.product.findMany.mock.calls[0][0].where;
    expect(JSON.stringify(where.OR)).toContain('4006381333931');
  });
});

describe('CatalogService — erratas y sinónimos en la búsqueda', () => {
  let prisma: any;
  let service: CatalogService;
  beforeEach(() => {
    prisma = {
      product: { findMany: jest.fn(), count: jest.fn() },
    };
    service = new CatalogService(
      prisma,
      {} as any,
      {} as any,
      {} as any,
      {
        cancelForCatalogOrder: jest
          .fn()
          .mockResolvedValue({ cancelled: false }),
      } as any
    );
  });

  it('los sinónimos amplían las condiciones de cada palabra', async () => {
    prisma.product.findMany.mockResolvedValue([]);
    prisma.product.count.mockResolvedValue(1);
    await service.getProducts({
      search: 'gaseosa',
      sort: 'newest',
      page: 1,
      limit: 20,
    } as any);
    const where = prisma.product.findMany.mock.calls[0][0].where;
    expect(JSON.stringify(where.AND)).toContain('refresco');
    expect(JSON.stringify(where.AND)).toContain('soda');
  });

  it('sin resultados corrige la errata, reintenta y avisa', async () => {
    const product = {
      id: 'p1',
      name: 'Harina PAN',
      price: 3,
      preparationTime: null,
      commerce: { id: 'c1', user: { reviewsReceived: [] } },
    };
    prisma.product.count.mockImplementation(async ({ where }: any) =>
      JSON.stringify(where).includes('harina') ? 1 : 0
    );
    prisma.product.findMany.mockImplementation(async (args: any) => {
      if (args.take === 3000) {
        return [
          { name: 'Harina PAN', brand: 'PAN', category: { name: 'Despensa' } },
        ];
      }
      return JSON.stringify(args.where).includes('harina') ? [product] : [];
    });
    const res: any = await service.getProducts({
      search: 'harnia',
      sort: 'newest',
      page: 1,
      limit: 20,
    } as any);
    expect(res.total).toBe(1);
    expect(res.correctedFrom).toBe('harnia');
    expect(res.correctedTo).toBe('harina');
  });

  it('si no hay corrección posible devuelve el resultado vacío tal cual', async () => {
    prisma.product.count.mockResolvedValue(0);
    prisma.product.findMany.mockImplementation(async (args: any) =>
      args.take === 3000
        ? [{ name: 'Harina PAN', brand: null, category: null }]
        : []
    );
    const res: any = await service.getProducts({
      search: 'zzzzzz',
      sort: 'newest',
      page: 1,
      limit: 20,
    } as any);
    expect(res.total).toBe(0);
    expect(res.correctedTo).toBeUndefined();
  });
});

describe('CatalogService — producto patrocinado en la búsqueda', () => {
  const sponsoredProduct = (id: string, open: boolean | null) => ({
    id,
    name: 'Harina PAN',
    price: 3,
    preparationTime: null,
    commerce: {
      id: 'c9',
      businessHours:
        open === null
          ? null
          : {
              timezone: 'America/Caracas',
              days: open
                ? Object.fromEntries(
                    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map(
                      (d) => [d, [{ open: '00:00', close: '23:59' }]]
                    )
                  )
                : { mon: [{ open: '00:00', close: '00:01' }] },
            },
      user: { reviewsReceived: [] },
    },
  });
  let prisma: any;
  let service: CatalogService;
  beforeEach(() => {
    prisma = {
      product: {
        findMany: jest.fn().mockImplementation(async (args: any) =>
          args.where.sponsoredPlacements
            ? [sponsoredProduct('sp1', null), sponsoredProduct('sp2', false)]
            : [
                {
                  id: 'sp1',
                  preparationTime: null,
                  commerce: { id: 'c9', user: { reviewsReceived: [] } },
                },
                {
                  id: 'n2',
                  preparationTime: null,
                  commerce: { id: 'c1', user: { reviewsReceived: [] } },
                },
              ]
        ),
        count: jest.fn().mockResolvedValue(2),
      },
    };
    service = new CatalogService(
      prisma,
      {} as any,
      {} as any,
      {} as any,
      {
        cancelForCatalogOrder: jest
          .fn()
          .mockResolvedValue({ cancelled: false }),
      } as any
    );
  });

  it('con texto de búsqueda en la página 1 devuelve uno patrocinado (no cerrado) y lo quita de la lista', async () => {
    const res: any = await service.getProducts({
      search: 'harina',
      sort: 'newest',
      page: 1,
      limit: 20,
    } as any);
    expect(res.sponsored.id).toBe('sp1'); // sp2 está cerrado
    expect(res.data.map((p: any) => p.id)).toEqual(['n2']);
    const sponsoredCall = prisma.product.findMany.mock.calls.find(
      (c: any) => c[0].where.sponsoredPlacements
    );
    expect(sponsoredCall[0].where.AND).toBeDefined();
  });

  it('sin texto ni categoría, en otra página o con zona, no hay patrocinado', async () => {
    for (const dto of [
      { sort: 'newest', page: 1, limit: 20 },
      { search: 'harina', sort: 'newest', page: 2, limit: 20 },
      { search: 'harina', city: 'Caracas', sort: 'newest', page: 1, limit: 20 },
    ]) {
      const res: any = await service.getProducts(dto as any);
      expect(res.sponsored).toBeUndefined();
    }
  });

  it('si falla buscar el patrocinado, la búsqueda sigue normal', async () => {
    prisma.product.findMany.mockImplementation(async (args: any) => {
      if (args.where.sponsoredPlacements) throw new Error('boom');
      return [
        {
          id: 'n2',
          preparationTime: null,
          commerce: { id: 'c1', user: { reviewsReceived: [] } },
        },
      ];
    });
    const res: any = await service.getProducts({
      search: 'harina',
      sort: 'newest',
      page: 1,
      limit: 20,
    } as any);
    expect(res.sponsored).toBeUndefined();
    expect(res.data).toHaveLength(1);
  });
});

describe('CatalogService.getDirectory', () => {
  function build(rows: any[] = [], total = rows.length) {
    const prisma: any = {
      commerce: {
        findMany: jest.fn().mockResolvedValue(rows),
        count: jest.fn().mockResolvedValue(total),
        groupBy: jest.fn().mockResolvedValue([
          { city: 'El Triunfo', _count: { _all: 3 } },
          { city: null, _count: { _all: 1 } },
        ]),
      },
      catalogOrder: {
        groupBy: jest
          .fn()
          .mockResolvedValue([{ commerceId: 'c1', _count: { _all: 2 } }]),
      },
      serviceRequest: {
        groupBy: jest
          .fn()
          .mockResolvedValue([{ providerId: 'u1', _count: { _all: 1 } }]),
      },
      counterSale: { findMany: jest.fn().mockResolvedValue([]) },
      product: {
        groupBy: jest
          .fn()
          .mockResolvedValue([
            { commerceId: 'c1', _max: { updatedAt: new Date('2020-01-01') } },
          ]),
      },
    };
    return {
      prisma,
      service: new CatalogService(
        prisma,
        {} as any,
        {} as any,
        {} as any,
        {
          cancelForCatalogOrder: jest
            .fn()
            .mockResolvedValue({ cancelled: false }),
        } as any
      ),
    };
  }

  it('solo lista tiendas publicadas de cuentas activas y devuelve las localidades', async () => {
    const { prisma, service } = build([
      {
        id: 'c1',
        name: 'Abasto Luz',
        slug: 'luz',
        type: 'Abasto',
        description: 'x'.repeat(300),
        city: 'El Triunfo',
        municipality: 'Casacoima',
        parish: null,
        state: 'Delta Amacuro',
        avgRating: 4.5,
        reviewsCount: 2,
        storeLogo: null,
        updatedAt: new Date(),
        userId: 'u1',
        user: {
          phoneVerifiedAt: new Date('2026-01-01'),
          kycStatus: 'APPROVED',
        },
        _count: { products: 7 },
      },
    ]);
    const res = await service.getDirectory({});
    expect(prisma.commerce.findMany.mock.calls[0][0].where).toEqual({
      slug: { not: null },
      isPublic: true,
      user: { isActive: true },
    });
    expect(res.data[0]).toMatchObject({ slug: 'luz', productCount: 7 });
    expect(res.data[0].description).toHaveLength(160);
    expect(res.localities).toEqual([{ name: 'El Triunfo', count: 3 }]);
    // Confianza: señales separadas y operaciones = pedidos + servicios cerrados.
    expect(res.data[0].trust).toEqual({
      phoneVerified: true,
      identityVerified: true,
      completedOperations: 3,
      hasHistory: true,
    });
    // Catálogo sin tocar desde 2020: se avisa que puede estar desactualizado.
    expect(res.data[0].catalogStale).toBe(true);
  });

  it('las ventas de mostrador suman a la confianza como máximo una por día', async () => {
    const row = {
      id: 'c1',
      name: 'Abasto Luz',
      slug: 'luz',
      type: 'Abasto',
      description: null,
      city: 'El Triunfo',
      municipality: null,
      parish: null,
      state: null,
      avgRating: 0,
      reviewsCount: 0,
      storeLogo: null,
      updatedAt: new Date(),
      userId: 'u1',
      user: { phoneVerifiedAt: null, kycStatus: 'NONE' },
      _count: { products: 1 },
    };
    const { prisma, service } = build([row]);
    // 3 ventas en 2 días de Caracas distintos.
    prisma.counterSale.findMany.mockResolvedValue([
      { commerceId: 'c1', soldAt: new Date('2026-12-15T15:00:00Z') },
      { commerceId: 'c1', soldAt: new Date('2026-12-15T16:00:00Z') },
      { commerceId: 'c1', soldAt: new Date('2026-12-16T15:00:00Z') },
    ]);
    const res = await service.getDirectory({});
    // 2 pedidos/servicios (mock) + 1 servicio = 3, más 2 días con ventas.
    expect(res.data[0].trust.completedOperations).toBe(5);
    expect(
      prisma.counterSale.findMany.mock.calls[0][0].where.commerceId
    ).toEqual({ in: ['c1'] });
  });

  it('filtra por localidad (ciudad, municipio o parroquia) y busca sin acentos', async () => {
    const { prisma, service } = build();
    await service.getDirectory({
      locality: 'Sierra Imataca',
      search: 'ferreteria',
      limit: '99',
    });
    const call = prisma.commerce.findMany.mock.calls[0][0];
    expect(call.take).toBe(24);
    const text = JSON.stringify(call.where.AND);
    expect(text).toContain('Sierra Imataca');
    expect(text).toContain('"city"');
    expect(text).toContain('"parish"');
    expect(text).toContain('ferretería');
  });
});
