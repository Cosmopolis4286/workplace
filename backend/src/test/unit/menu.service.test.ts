import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  MenuService,
  assertCompareAtPrice,
  resolveOfferEnd,
} from '../../domains/commerce-core/menu/menu.service';
import { PrismaService } from '../../prisma/prisma.service';
import { CommerceResolverService } from '../../common/commerce-resolver/commerce-resolver.service';
import { PLAN_LIMITS_FACADE } from '../../domains/money/plans/plan-limits.facade';
import { NotificationsService } from '../../domains/engagement/notifications/notifications.service';
import { CreateCategoryDto } from '../../domains/commerce-core/menu/dto/create-category.dto';
import { CreateProductDto } from '../../domains/commerce-core/menu/dto/create-product.dto';
import { CreateBundleDto } from '../../domains/commerce-core/menu/dto/create-bundle.dto';
import {
  UpdateStockDto,
  StockUpdateType,
} from '../../domains/commerce-core/menu/dto/update-stock.dto';
import { I18nService } from 'nestjs-i18n';

const FUTURE = new Date(Date.now() + 7 * 864e5).toISOString();

describe('MenuService', () => {
  let service: MenuService;

  const mockPrismaService = {
    commerce: {
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
    follow: { findMany: jest.fn() },
    productFavorite: { findMany: jest.fn(), updateMany: jest.fn() },
    category: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
    },
    product: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      count: jest.fn(),
    },
    productBundleItem: { count: jest.fn() },
    productRecipeItem: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    $queryRaw: jest.fn(),
    // $transaction(array) en los services reales ejecuta cada promesa y
    // devuelve sus resultados — el mock replica eso con Promise.all en vez
    // de requerir que cada test stubee una transacción real.
    $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
  };

  const mockPlanLimitsService = {
    assertCanPublish: jest.fn().mockResolvedValue(undefined),
    assertProductLimit: jest.fn(),
  };

  const mockCommerceResolverService = {
    // MenuService ya no auto-crea (resolveOrCreate eliminado): los tests
    // simulan un usuario que ya tiene su Commerce 'commerce-123'.
    resolve: jest.fn(async (userId: string) => {
      const commerce = await mockPrismaService.commerce.findUnique({
        where: { userId },
      });
      return commerce?.id ?? 'commerce-123';
    }),
  };

  const mockNotificationsService = {
    notifyLowStock: jest.fn(),
    notifyStoreOffer: jest.fn().mockResolvedValue(undefined),
    notifyFavoritePriceDrop: jest.fn().mockResolvedValue(undefined),
  };

  const mockI18nService = {
    t: jest.fn((key: string) => key),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockPrismaService.productBundleItem.count.mockResolvedValue(0);
    mockPrismaService.productRecipeItem.count.mockResolvedValue(0);
    mockPrismaService.productRecipeItem.findMany.mockResolvedValue([]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MenuService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
        {
          provide: CommerceResolverService,
          useValue: mockCommerceResolverService,
        },
        {
          provide: PLAN_LIMITS_FACADE,
          useValue: mockPlanLimitsService,
        },
        {
          provide: NotificationsService,
          useValue: mockNotificationsService,
        },
        {
          provide: I18nService,
          useValue: mockI18nService,
        },
      ],
    }).compile();

    service = module.get<MenuService>(MenuService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('Categories', () => {
    describe('getCategories', () => {
      it('should return categories for user', async () => {
        const userId = 'user-123';
        const mockCategories = [
          {
            id: 'cat-1',
            name: 'Bebidas',
            _count: { products: 5 },
          },
          {
            id: 'cat-2',
            name: 'Platos',
            _count: { products: 10 },
          },
        ];

        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
        });
        mockPrismaService.category.findMany.mockResolvedValue(mockCategories);

        const result = await service.getCategories(userId);

        expect(result).toEqual(mockCategories);
      });
    });

    describe('createCategory', () => {
      it('should create a new category successfully', async () => {
        const userId = 'user-123';
        const createCategoryDto: CreateCategoryDto = {
          name: 'Nueva Categoría',
          color: '#FF0000',
        };

        const mockCategory = {
          id: 'cat-123',
          commerceId: 'commerce-123',
          name: 'Nueva Categoría',
          color: '#FF0000',
        };

        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
        });
        mockPrismaService.category.findUnique.mockResolvedValue(null);
        mockPrismaService.category.create.mockResolvedValue(mockCategory);

        const result = await service.createCategory(userId, createCategoryDto);

        expect(result).toEqual(mockCategory);
      });
    });
  });

  describe('Products', () => {
    describe('getProducts', () => {
      it('should return paginated products for user', async () => {
        const userId = 'user-123';
        const mockProducts = [
          {
            id: 'prod-1',
            name: 'Hamburguesa',
            price: 12.99,
            category: { id: 'cat-1', name: 'Platos', color: '#FF0000' },
          },
        ];

        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
        });
        mockPrismaService.product.findMany.mockResolvedValue(mockProducts);
        mockPrismaService.product.count.mockResolvedValue(1);

        const result = await service.getProducts(userId);

        expect(result).toEqual({
          data: mockProducts,
          total: 1,
          page: 1,
          limit: 20,
          totalPages: 1,
        });
      });

      it('filters by search, categoryId and status server-side', async () => {
        const userId = 'user-123';
        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
        });
        mockPrismaService.product.findMany.mockResolvedValue([]);
        mockPrismaService.product.count.mockResolvedValue(0);

        await service.getProducts(userId, {
          search: 'burger',
          categoryId: 'cat-1',
          status: 'LOW_STOCK' as any,
          page: '2',
          limit: '10',
        });

        expect(mockPrismaService.product.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              commerceId: 'commerce-123',
              categoryId: 'cat-1',
              status: 'LOW_STOCK',
              OR: [
                { name: { contains: 'burger', mode: 'insensitive' } },
                { brand: { contains: 'burger', mode: 'insensitive' } },
              ],
            }),
            skip: 10,
            take: 10,
          })
        );
      });
    });

    describe('getProductsStats', () => {
      it('returns aggregated counters without loading all products into memory', async () => {
        const userId = 'user-123';
        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
        });
        mockPrismaService.product.count
          .mockResolvedValueOnce(50) // total
          .mockResolvedValueOnce(5) // lowStock
          .mockResolvedValueOnce(2); // outOfStock
        mockPrismaService.$queryRaw.mockResolvedValue([
          { totalvalue: 1234.5, totalcost: 800.25 },
        ]);

        const result = await service.getProductsStats(userId);

        expect(result).toEqual({
          total: 50,
          lowStock: 5,
          outOfStock: 2,
          totalValue: 1234.5,
          totalCost: 800.25,
        });
        expect(mockPrismaService.product.findMany).not.toHaveBeenCalled();
      });
    });

    describe('getProductsForSelector', () => {
      it('returns a minimal, unpaginated list for the sale product picker', async () => {
        const userId = 'user-123';
        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
        });
        mockPrismaService.product.findMany.mockResolvedValue([
          {
            id: 'prod-1',
            name: 'Hamburguesa',
            price: 12.99,
            stock: 5,
            image: null,
            unit: 'unidad',
            status: 'AVAILABLE',
          },
        ]);

        const result = await service.getProductsForSelector(userId, 'burg');

        expect(mockPrismaService.product.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              commerceId: 'commerce-123',
              status: { not: 'UNAVAILABLE' },
              name: { contains: 'burg', mode: 'insensitive' },
            }),
            take: 500,
          })
        );
        expect(result).toHaveLength(1);
      });
    });

    describe('createProduct', () => {
      it('should create a new product successfully', async () => {
        const userId = 'user-123';
        const createProductDto: CreateProductDto = {
          name: 'Nuevo Producto',
          description: 'Descripción del producto',
          price: 15.99,
          categoryId: 'cat-123',
          stock: 100,
          minStock: 10,
          cost: 8.5,
        };

        const mockProduct = {
          id: 'prod-123',
          commerceId: 'commerce-123',
          name: 'Nuevo Producto',
          description: 'Descripción del producto',
          price: 15.99,
          categoryId: 'cat-123',
          stock: 100,
          minStock: 10,
          cost: 8.5,
          category: { id: 'cat-123', name: 'Categoría', color: '#FF0000' },
        };

        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
        });
        mockPlanLimitsService.assertProductLimit.mockResolvedValue(undefined);
        mockPrismaService.category.findUnique.mockResolvedValue({
          id: 'cat-123',
          commerceId: 'commerce-123',
        });
        mockPrismaService.product.create.mockResolvedValue(mockProduct);

        const result = await service.createProduct(userId, createProductDto);

        expect(result).toEqual(mockProduct);
      });
    });

    describe('stock con decimales (kg, litros)', () => {
      const dto = (over: Record<string, unknown>) =>
        ({
          name: 'Queso',
          price: 9,
          categoryId: 'cat-123',
          minStock: 2,
          ...over,
        }) as CreateProductDto;

      beforeEach(() => {
        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
        });
        mockPlanLimitsService.assertProductLimit.mockResolvedValue(undefined);
        mockPrismaService.category.findUnique.mockResolvedValue({
          id: 'cat-123',
          commerceId: 'commerce-123',
        });
        mockPrismaService.product.create.mockResolvedValue({ id: 'p' });
      });

      it('12,5 kg se guarda como 13 con 0,5 vendido', async () => {
        await service.createProduct('u', dto({ stock: 12.5, unit: 'kg' }));
        const data = mockPrismaService.product.create.mock.calls.at(-1)[0].data;
        expect(data).toMatchObject({ stock: 13, stockFraction: 0.5 });
      });

      it('un producto por unidad rechaza decimales y no crea nada', async () => {
        mockPrismaService.product.create.mockClear();
        await expect(
          service.createProduct('u', dto({ stock: 2.5, unit: 'unidad' }))
        ).rejects.toThrow(/por unidad/);
        expect(mockPrismaService.product.create).not.toHaveBeenCalled();
      });

      it('sin unidad indicada se trata como unidad (enteros)', async () => {
        await expect(
          service.createProduct('u', dto({ stock: 0.5 }))
        ).rejects.toThrow(/por unidad/);
      });
    });

    describe('duplicateProduct', () => {
      const source = {
        id: 'p1',
        name: 'Arepa',
        description: 'Con queso',
        price: 5,
        cost: 2,
        stock: 10,
        minStock: 2,
        maxStock: 50,
        unit: 'unidad',
        status: 'AVAILABLE',
        image: '/uploads/a.jpg',
        preparationTime: 10,
        calories: null,
        ingredients: [],
        allergens: [],
        tags: ['sin gluten'],
        brand: null,
        forSale: true,
        bnplEligible: true,
        minMarginPct: null,
        categoryId: 'cat-1',
        subcategoryId: null,
        isBundle: false,
        isFeatured: true,
        gtin: '7501031311309',
        salesCount: 9,
      };

      beforeEach(() => {
        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
        });
        mockPlanLimitsService.assertProductLimit.mockResolvedValue(undefined);
        mockPrismaService.product.count.mockResolvedValue(4);
        mockPrismaService.product.create.mockImplementation(async (a: any) => ({
          id: 'p2',
          ...a.data,
        }));
      });

      it('copia el producto al final de su categoría, sin destacar ni código de barras', async () => {
        mockPrismaService.product.findFirst.mockResolvedValue(source);
        await service.duplicateProduct('user-1', 'p1');
        const data = mockPrismaService.product.create.mock.calls[0][0].data;
        expect(data.name).toBe('Arepa (copia)');
        expect(data.sortOrder).toBe(4);
        expect(data.commerceId).toBe('commerce-123');
        expect(data.categoryId).toBe('cat-1');
        expect(data.price).toBe(5);
        expect(data.tags).toEqual(['sin gluten']);
        expect(data).not.toHaveProperty('gtin');
        expect(data).not.toHaveProperty('isFeatured');
        expect(data).not.toHaveProperty('salesCount');
        expect(data).not.toHaveProperty('offerEndsAt');
      });

      it('solo busca productos del propio comercio', async () => {
        mockPrismaService.product.findFirst.mockResolvedValue(null);
        await expect(
          service.duplicateProduct('user-1', 'ajeno')
        ).rejects.toThrow('Producto no encontrado');
        expect(mockPrismaService.product.findFirst).toHaveBeenCalledWith({
          where: { id: 'ajeno', commerceId: 'commerce-123' },
        });
        expect(mockPrismaService.product.create).not.toHaveBeenCalled();
      });

      it('no duplica packs', async () => {
        mockPrismaService.product.findFirst.mockResolvedValue({
          ...source,
          isBundle: true,
        });
        await expect(service.duplicateProduct('user-1', 'p1')).rejects.toThrow(
          /packs/
        );
        expect(mockPrismaService.product.create).not.toHaveBeenCalled();
      });

      it('respeta el límite de productos del plan', async () => {
        mockPrismaService.product.findFirst.mockResolvedValue(source);
        mockPlanLimitsService.assertProductLimit.mockRejectedValue(
          new Error('limit')
        );
        await expect(service.duplicateProduct('user-1', 'p1')).rejects.toThrow(
          'limit'
        );
        expect(mockPrismaService.product.create).not.toHaveBeenCalled();
      });

      it('recorta nombres muy largos para que la copia no se pase', async () => {
        mockPrismaService.product.findFirst.mockResolvedValue({
          ...source,
          name: 'x'.repeat(200),
        });
        await service.duplicateProduct('user-1', 'p1');
        const data = mockPrismaService.product.create.mock.calls[0][0].data;
        expect(data.name.length).toBe(120);
        expect(data.name.endsWith(' (copia)')).toBe(true);
      });
    });

    describe('oferta (precio anterior)', () => {
      beforeEach(() => {
        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
        });
        mockPlanLimitsService.assertProductLimit.mockResolvedValue(undefined);
        mockPrismaService.category.findUnique.mockResolvedValue({
          id: 'cat-123',
          commerceId: 'commerce-123',
        });
        mockPrismaService.product.create.mockResolvedValue({ id: 'p' });
      });

      it('assertCompareAtPrice solo acepta un precio anterior mayor', () => {
        expect(() => assertCompareAtPrice(10, null)).not.toThrow();
        expect(() => assertCompareAtPrice(10, undefined)).not.toThrow();
        expect(() => assertCompareAtPrice(10, 12)).not.toThrow();
        expect(() => assertCompareAtPrice(10, 10)).toThrow(BadRequestException);
        expect(() => assertCompareAtPrice(10, 8)).toThrow(BadRequestException);
      });

      it('createProduct rechaza destacar un séptimo producto', async () => {
        mockPrismaService.product.count.mockResolvedValue(6);
        await expect(
          service.createProduct('user-123', {
            name: 'X',
            price: 10,
            isFeatured: true,
            categoryId: 'cat-123',
          } as CreateProductDto)
        ).rejects.toBeInstanceOf(ConflictException);
        expect(mockPrismaService.product.create).not.toHaveBeenCalled();
      });

      it('createProduct deja destacar mientras haya lugar', async () => {
        mockPrismaService.product.count.mockResolvedValue(2);
        await service.createProduct('user-123', {
          name: 'X',
          price: 10,
          isFeatured: true,
          categoryId: 'cat-123',
        } as CreateProductDto);
        expect(
          mockPrismaService.product.create.mock.calls[0][0].data.isFeatured
        ).toBe(true);
      });

      it('createProduct rechaza un precio anterior que no es mayor', async () => {
        await expect(
          service.createProduct('user-123', {
            name: 'X',
            price: 10,
            compareAtPrice: 10,
            categoryId: 'cat-123',
          } as CreateProductDto)
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(mockPrismaService.product.create).not.toHaveBeenCalled();
      });

      it('createProduct guarda la oferta cuando es válida', async () => {
        await service.createProduct('user-123', {
          name: 'X',
          price: 10,
          compareAtPrice: 15,
          offerEndsAt: FUTURE,
          categoryId: 'cat-123',
        } as CreateProductDto);
        const data = mockPrismaService.product.create.mock.calls[0][0].data;
        expect(data.compareAtPrice).toBe(15);
        expect(data.offerEndsAt).toEqual(new Date(FUTURE));
      });

      it('createProduct exige fecha de fin cuando hay precio anterior', async () => {
        await expect(
          service.createProduct('user-123', {
            name: 'X',
            price: 10,
            compareAtPrice: 15,
            categoryId: 'cat-123',
          } as CreateProductDto)
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(mockPrismaService.product.create).not.toHaveBeenCalled();
      });

      it('resolveOfferEnd valida la fecha de fin de la oferta', () => {
        const none = { compareAtPrice: null, offerEndsAt: null };
        expect(resolveOfferEnd({}, none)).toBeUndefined();
        expect(resolveOfferEnd({ compareAtPrice: null }, none)).toBeNull();
        expect(
          resolveOfferEnd({ compareAtPrice: 9, offerEndsAt: FUTURE }, none)
        ).toEqual(new Date(FUTURE));
        expect(() => resolveOfferEnd({ compareAtPrice: 9 }, none)).toThrow(
          BadRequestException
        );
        expect(() =>
          resolveOfferEnd(
            { compareAtPrice: 9, offerEndsAt: '2020-01-01T00:00:00Z' },
            none
          )
        ).toThrow(BadRequestException);
        // Oferta anterior sin fecha: se puede editar el producto sin tocarla.
        expect(
          resolveOfferEnd({}, { compareAtPrice: 9, offerEndsAt: null })
        ).toBe(undefined);
      });

      function current(over: any = {}) {
        mockPrismaService.product.findUnique.mockResolvedValue({
          id: 'p1',
          commerceId: 'commerce-123',
          price: 10,
          compareAtPrice: 15,
          stock: 5,
          minStock: 5,
          maxStock: 100,
          status: 'AVAILABLE',
          isBundle: false,
          ...over,
        });
        mockPrismaService.product.update.mockResolvedValue({ id: 'p1' });
      }

      it('updateProduct rechaza bajar el precio anterior al precio', async () => {
        current();
        await expect(
          service.updateProduct('user-123', 'p1', { compareAtPrice: 9 })
        ).rejects.toBeInstanceOf(BadRequestException);
      });

      it('updateProduct quita la oferta si el precio sube hasta alcanzarla', async () => {
        current();
        await service.updateProduct('user-123', 'p1', { price: 15 });
        const data = mockPrismaService.product.update.mock.calls[0][0].data;
        expect(data.compareAtPrice).toBeNull();
        expect(data.offerEndsAt).toBeNull();
      });

      it('updateProduct conserva la oferta si el nuevo precio sigue por debajo', async () => {
        current();
        await service.updateProduct('user-123', 'p1', { price: 12 });
        expect(
          'compareAtPrice' in
            mockPrismaService.product.update.mock.calls[0][0].data
        ).toBe(false);
      });

      it('updateProduct quita la oferta con compareAtPrice null', async () => {
        current();
        await service.updateProduct('user-123', 'p1', { compareAtPrice: null });
        const data = mockPrismaService.product.update.mock.calls[0][0].data;
        expect(data.compareAtPrice).toBeNull();
        expect(data.offerEndsAt).toBeNull();
      });
    });

    describe('aviso de ofertas a seguidores', () => {
      const flush = () => new Promise((r) => setImmediate(r));

      function setup(over: any = {}) {
        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
          name: 'Panadería Ana',
          slug: 'ana',
          isPublic: true,
          userId: 'owner-1',
          settings: { currency: 'USD' },
          ...over.commerce,
        });
        mockPrismaService.commerce.updateMany.mockResolvedValue({
          count: over.claimed ?? 1,
        });
        mockPrismaService.follow.findMany.mockResolvedValue(
          over.followers ?? [{ followerId: 'f1' }, { followerId: 'f2' }]
        );
        mockPrismaService.product.findUnique.mockResolvedValue({
          id: 'p1',
          commerceId: 'commerce-123',
          price: 10,
          compareAtPrice: over.prevCompareAt ?? null,
          stock: 5,
          minStock: 5,
          maxStock: 100,
          status: 'AVAILABLE',
          isBundle: false,
        });
        mockPrismaService.product.update.mockResolvedValue({
          id: 'p1',
          name: 'Pan',
          price: 8,
          compareAtPrice: 10,
          forSale: true,
          status: 'AVAILABLE',
          ...over.updated,
        });
      }
      const edit = () =>
        service.updateProduct('user-123', 'p1', {
          price: 8,
          compareAtPrice: 10,
          offerEndsAt: FUTURE,
        });

      it('avisa a los seguidores al abrir una oferta, solo a la bandeja', async () => {
        setup();
        await edit();
        await flush();
        expect(mockNotificationsService.notifyStoreOffer).toHaveBeenCalledTimes(
          2
        );
        expect(mockNotificationsService.notifyStoreOffer).toHaveBeenCalledWith(
          'f1',
          expect.objectContaining({
            storeName: 'Panadería Ana',
            productName: 'Pan',
            priceLabel: '$8.00',
            previousLabel: '$10.00',
            percent: 20,
            link: '/loja/ana/p/p1',
          })
        );
      });

      it('no avisa dos veces el mismo día (límite por tienda)', async () => {
        setup({ claimed: 0 });
        await edit();
        await flush();
        expect(mockPrismaService.follow.findMany).not.toHaveBeenCalled();
        expect(
          mockNotificationsService.notifyStoreOffer
        ).not.toHaveBeenCalled();
      });

      it('no avisa si la oferta ya existía', async () => {
        setup({ prevCompareAt: 12 });
        await edit();
        await flush();
        expect(mockPrismaService.commerce.updateMany).not.toHaveBeenCalled();
      });

      it('no avisa de tiendas ocultas ni de productos no disponibles', async () => {
        setup({ commerce: { isPublic: false } });
        await edit();
        await flush();
        expect(
          mockNotificationsService.notifyStoreOffer
        ).not.toHaveBeenCalled();

        setup({ updated: { status: 'UNAVAILABLE' } });
        await edit();
        await flush();
        expect(
          mockNotificationsService.notifyStoreOffer
        ).not.toHaveBeenCalled();
      });

      it('si falla el aviso, la edición del producto igual se guarda', async () => {
        setup();
        mockPrismaService.follow.findMany.mockRejectedValue(new Error('db'));
        await expect(edit()).resolves.toMatchObject({ id: 'p1' });
        await flush();
      });
    });

    describe('aviso de bajada de precio a favoritos', () => {
      const flush = () => new Promise((r) => setImmediate(r));

      function setup(over: any = {}) {
        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
          name: 'Panadería Ana',
          slug: 'ana',
          isPublic: true,
          userId: 'owner-1',
          settings: { currency: 'USD' },
          ...over.commerce,
        });
        mockPrismaService.commerce.updateMany.mockResolvedValue({ count: 0 });
        mockPrismaService.follow.findMany.mockResolvedValue([]);
        mockPrismaService.productFavorite.findMany.mockResolvedValue(
          over.favorites ?? [{ userId: 'u1' }, { userId: 'u2' }]
        );
        mockPrismaService.productFavorite.updateMany.mockResolvedValue({
          count: over.claimed ?? 1,
        });
        mockPrismaService.product.findUnique.mockResolvedValue({
          id: 'p1',
          commerceId: 'commerce-123',
          price: over.prevPrice ?? 10,
          compareAtPrice: null,
          stock: 5,
          minStock: 5,
          maxStock: 100,
          status: 'AVAILABLE',
          isBundle: false,
        });
        mockPrismaService.product.update.mockResolvedValue({
          id: 'p1',
          name: 'Pan',
          price: over.newPrice ?? 8,
          compareAtPrice: null,
          forSale: true,
          status: 'AVAILABLE',
          ...over.updated,
        });
      }
      const edit = (price = 8) =>
        service.updateProduct('user-123', 'p1', { price });

      it('avisa a quienes lo tienen en favoritos cuando el precio baja de verdad', async () => {
        setup();
        await edit();
        await flush();
        expect(
          mockNotificationsService.notifyFavoritePriceDrop
        ).toHaveBeenCalledTimes(2);
        expect(
          mockNotificationsService.notifyFavoritePriceDrop
        ).toHaveBeenCalledWith(
          'u1',
          expect.objectContaining({
            productName: 'Pan',
            storeName: 'Panadería Ana',
            priceLabel: '$8.00',
            previousLabel: '$10.00',
            percent: 20,
            link: '/loja/ana/p/p1',
          })
        );
      });

      it('no avisa a la persona dueña de la tienda ni a cuentas suspendidas', async () => {
        setup();
        await edit();
        await flush();
        const where =
          mockPrismaService.productFavorite.findMany.mock.calls[0][0].where;
        expect(where.userId).toEqual({ not: 'owner-1' });
        expect(where.user).toEqual({ isActive: true });
        expect(where.productId).toBe('p1');
      });

      it('un descuento menor a 10% o una subida no avisa', async () => {
        setup({ newPrice: 9.5 });
        await edit(9.5);
        await flush();
        setup({ newPrice: 12 });
        await edit(12);
        await flush();
        expect(
          mockPrismaService.productFavorite.findMany
        ).not.toHaveBeenCalled();
        expect(
          mockNotificationsService.notifyFavoritePriceDrop
        ).not.toHaveBeenCalled();
      });

      it('un favorito ya avisado hoy no recibe otro aviso (reserva atómica)', async () => {
        setup({ claimed: 0 });
        await edit();
        await flush();
        expect(
          mockNotificationsService.notifyFavoritePriceDrop
        ).not.toHaveBeenCalled();
        const claim =
          mockPrismaService.productFavorite.updateMany.mock.calls[0][0];
        expect(claim.where.OR).toEqual([
          { priceAlertAt: null },
          { priceAlertAt: { lt: expect.any(Date) } },
        ]);
      });

      it('tiendas ocultas y productos no disponibles no avisan', async () => {
        setup({ commerce: { isPublic: false } });
        await edit();
        await flush();
        setup({ updated: { status: 'UNAVAILABLE' } });
        await edit();
        await flush();
        expect(
          mockNotificationsService.notifyFavoritePriceDrop
        ).not.toHaveBeenCalled();
      });

      it('si falla el aviso, la edición igual se guarda', async () => {
        setup();
        mockPrismaService.productFavorite.findMany.mockRejectedValue(
          new Error('db')
        );
        await expect(edit()).resolves.toMatchObject({ id: 'p1' });
        await flush();
      });
    });

    describe('updateStock', () => {
      it('should update product stock successfully', async () => {
        const userId = 'user-123';
        const productId = 'prod-123';
        const updateStockDto: UpdateStockDto = {
          type: StockUpdateType.ADD,
          quantity: 50,
        };

        const existingProduct = {
          id: productId,
          commerceId: 'commerce-123',
          name: 'Producto Test',
          stock: 100,
          minStock: 10,
        };

        const updatedProduct = {
          ...existingProduct,
          stock: 150,
          category: { id: 'cat-123', name: 'Categoría', color: '#FF0000' },
        };

        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
        });
        mockPrismaService.product.findUnique.mockResolvedValue(existingProduct);
        mockPrismaService.product.update.mockResolvedValue(updatedProduct);

        const result = await service.updateStock(
          userId,
          productId,
          updateStockDto
        );

        expect(result).toEqual(updatedProduct);
      });

      describe('atomicidad y estado', () => {
        const base = {
          id: 'p-1',
          commerceId: 'commerce-123',
          name: 'P',
          isBundle: false,
          minStock: 10,
        };
        beforeEach(() => {
          mockPrismaService.commerce.findUnique.mockResolvedValue({
            id: 'commerce-123',
          });
          mockPrismaService.product.updateMany.mockResolvedValue({ count: 1 });
          mockNotificationsService.notifyLowStock.mockResolvedValue(undefined);
          mockPrismaService.product.update.mockImplementation(
            async (a: any) => ({ ...base, ...a.data })
          );
        });

        it('suma con increment atómico (sin leer-calcular-escribir)', async () => {
          mockPrismaService.product.findUnique.mockResolvedValue({
            ...base,
            stock: 50,
            status: 'AVAILABLE',
          });
          await service.updateStock('u', 'p-1', {
            type: StockUpdateType.ADD,
            quantity: 5,
          });
          expect(mockPrismaService.product.updateMany).toHaveBeenCalledWith({
            where: { id: 'p-1', commerceId: 'commerce-123' },
            data: { stock: { increment: 5 } },
          });
        });

        it('un producto pausado sigue pausado al reponer stock', async () => {
          mockPrismaService.product.findUnique.mockResolvedValue({
            ...base,
            stock: 50,
            status: 'UNAVAILABLE',
          });
          const r = await service.updateStock('u', 'p-1', {
            type: StockUpdateType.ADD,
            quantity: 5,
          });
          expect(r.status).toBe('UNAVAILABLE');
        });

        it('stock en 0 queda OUT_OF_STOCK y bajo el mínimo LOW_STOCK', async () => {
          mockPrismaService.product.findUnique.mockResolvedValue({
            ...base,
            stock: 0,
            status: 'AVAILABLE',
          });
          const r = await service.updateStock('u', 'p-1', {
            type: StockUpdateType.SET,
            quantity: 0,
          });
          expect(r.status).toBe('OUT_OF_STOCK');
        });

        it('fijar la cantidad es un conteo nuevo: borra la parte vendida', async () => {
          mockPrismaService.product.findUnique.mockResolvedValue({
            ...base,
            stock: 12,
            status: 'AVAILABLE',
          });
          await service.updateStock('u', 'p-1', {
            type: StockUpdateType.SET,
            quantity: 12,
          });
          expect(mockPrismaService.product.updateMany).toHaveBeenCalledWith({
            where: { id: 'p-1', commerceId: 'commerce-123' },
            data: { stock: 12, stockFraction: 0 },
          });
        });

        it('al quedar en 0 descarta la fracción pendiente', async () => {
          mockPrismaService.product.findUnique.mockResolvedValue({
            ...base,
            stock: 0,
            status: 'AVAILABLE',
          });
          await service.updateStock('u', 'p-1', {
            type: StockUpdateType.SUBTRACT,
            quantity: 1,
          });
          const lastUpdate =
            mockPrismaService.product.update.mock.calls.at(-1)[0];
          expect(lastUpdate.data).toMatchObject({
            status: 'OUT_OF_STOCK',
            stockFraction: 0,
          });
        });

        it('no permite ajustar el stock de un pack', async () => {
          mockPrismaService.product.findUnique.mockResolvedValue({
            ...base,
            isBundle: true,
            stock: 0,
            status: 'AVAILABLE',
          });
          await expect(
            service.updateStock('u', 'p-1', {
              type: StockUpdateType.ADD,
              quantity: 1,
            })
          ).rejects.toBeInstanceOf(ConflictException);
        });
      });
    });

    describe('createBundle', () => {
      const userId = 'user-123';
      const bundleDto: CreateBundleDto = {
        name: 'Combo Familiar',
        price: 40,
        categoryId: 'cat-123',
        items: [
          { productId: 'prod-1', quantity: 2 },
          { productId: 'prod-2', quantity: 1 },
        ],
      };

      it('creates a bundle when all components belong to the same commerce', async () => {
        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
        });
        mockPrismaService.category.findUnique.mockResolvedValue({
          id: 'cat-123',
          commerceId: 'commerce-123',
        });
        mockPrismaService.product.findMany.mockResolvedValue([
          { id: 'prod-1', commerceId: 'commerce-123', isBundle: false },
          { id: 'prod-2', commerceId: 'commerce-123', isBundle: false },
        ]);
        const created = { id: 'bundle-1', isBundle: true, ...bundleDto };
        mockPrismaService.product.create.mockResolvedValue(created);

        const result = await service.createBundle(userId, bundleDto);

        expect(result).toEqual(created);
        expect(mockPrismaService.product.create).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              isBundle: true,
              bundleItems: {
                create: [
                  { componentProductId: 'prod-1', quantity: 2 },
                  { componentProductId: 'prod-2', quantity: 1 },
                ],
              },
            }),
          })
        );
      });

      it('rejects a component that belongs to another commerce', async () => {
        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
        });
        mockPrismaService.category.findUnique.mockResolvedValue({
          id: 'cat-123',
          commerceId: 'commerce-123',
        });
        mockPrismaService.product.findMany.mockResolvedValue([
          { id: 'prod-1', commerceId: 'commerce-123', isBundle: false },
          { id: 'prod-2', commerceId: 'otro-comercio', isBundle: false },
        ]);

        await expect(
          service.createBundle(userId, bundleDto)
        ).rejects.toBeInstanceOf(Error);
        expect(mockPrismaService.product.create).not.toHaveBeenCalled();
      });

      it('rejects a component that is itself a bundle (no nested bundles)', async () => {
        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
        });
        mockPrismaService.category.findUnique.mockResolvedValue({
          id: 'cat-123',
          commerceId: 'commerce-123',
        });
        mockPrismaService.product.findMany.mockResolvedValue([
          { id: 'prod-1', commerceId: 'commerce-123', isBundle: false },
          { id: 'prod-2', commerceId: 'commerce-123', isBundle: true },
        ]);

        await expect(
          service.createBundle(userId, bundleDto)
        ).rejects.toBeInstanceOf(Error);
        expect(mockPrismaService.product.create).not.toHaveBeenCalled();
      });

      it('rejects duplicate product ids in the items list', async () => {
        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
        });
        mockPrismaService.category.findUnique.mockResolvedValue({
          id: 'cat-123',
          commerceId: 'commerce-123',
        });

        const dupDto = {
          ...bundleDto,
          items: [
            { productId: 'prod-1', quantity: 1 },
            { productId: 'prod-1', quantity: 2 },
          ],
        };

        await expect(
          service.createBundle(userId, dupDto)
        ).rejects.toBeInstanceOf(Error);
        expect(mockPrismaService.product.findMany).not.toHaveBeenCalled();
      });

      it('rejects if a component product does not exist', async () => {
        mockPrismaService.commerce.findUnique.mockResolvedValue({
          id: 'commerce-123',
        });
        mockPrismaService.category.findUnique.mockResolvedValue({
          id: 'cat-123',
          commerceId: 'commerce-123',
        });
        mockPrismaService.product.findMany.mockResolvedValue([
          { id: 'prod-1', commerceId: 'commerce-123', isBundle: false },
        ]);

        await expect(
          service.createBundle(userId, bundleDto)
        ).rejects.toBeInstanceOf(Error);
        expect(mockPrismaService.product.create).not.toHaveBeenCalled();
      });
    });
  });

  describe('Recetas', () => {
    const uid = '11111111-1111-4111-8111-111111111111';
    beforeEach(() => {
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        id: 'commerce-123',
      });
      mockPrismaService.product.findUnique.mockResolvedValue({
        id: 'dish',
        commerceId: 'commerce-123',
        isBundle: false,
      });
      mockPrismaService.productRecipeItem.count.mockResolvedValue(0);
      mockPrismaService.productRecipeItem.findMany.mockResolvedValue([]);
    });

    it('rechaza insumos de otro comercio', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([
        { id: uid, commerceId: 'otro', isBundle: false, recipeItems: [] },
      ]);
      await expect(
        service.setRecipe('u', 'dish', {
          items: [{ ingredientProductId: uid, quantity: 1 }],
        })
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rechaza insumos que ya son platos con receta (sin anidar)', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([
        {
          id: uid,
          commerceId: 'commerce-123',
          isBundle: false,
          recipeItems: [{ id: 'r' }],
        },
      ]);
      await expect(
        service.setRecipe('u', 'dish', {
          items: [{ ingredientProductId: uid, quantity: 1 }],
        })
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('rechaza repetir insumos y usar el propio plato', async () => {
      await expect(
        service.setRecipe('u', 'dish', {
          items: [
            { ingredientProductId: uid, quantity: 1 },
            { ingredientProductId: uid, quantity: 2 },
          ],
        })
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(
        service.setRecipe('u', 'dish', {
          items: [{ ingredientProductId: 'dish', quantity: 1 }],
        })
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('guarda la receta reemplazando la anterior', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([
        {
          id: uid,
          commerceId: 'commerce-123',
          isBundle: false,
          recipeItems: [],
        },
      ]);
      await service.setRecipe('u', 'dish', {
        items: [{ ingredientProductId: uid, quantity: 3 }],
      });
      expect(mockPrismaService.productRecipeItem.deleteMany).toHaveBeenCalled();
      expect(
        mockPrismaService.productRecipeItem.createMany
      ).toHaveBeenCalledWith({
        data: [
          { dishProductId: 'dish', ingredientProductId: uid, quantity: 3 },
        ],
      });
    });

    it('un plato con receta no pasa a OUT_OF_STOCK por su propio stock', async () => {
      mockPrismaService.productRecipeItem.findMany.mockResolvedValue([
        { dishProductId: 'dish' },
      ]);
      mockPrismaService.product.findUnique.mockResolvedValue({
        id: 'dish',
        commerceId: 'commerce-123',
        isBundle: false,
        stock: 0,
        minStock: 5,
        status: 'OUT_OF_STOCK',
      });
      mockPrismaService.product.updateMany.mockResolvedValue({ count: 1 });
      mockPrismaService.product.update.mockImplementation(async (a: any) => ({
        ...a.data,
      }));
      const r = await service.updateStock('u', 'dish', {
        type: StockUpdateType.SET,
        quantity: 0,
      });
      expect(r.status).toBe('AVAILABLE');
    });

    it('calcula el costo estimado y cuántos platos alcanzan', async () => {
      mockPrismaService.productRecipeItem.findMany.mockResolvedValue([
        {
          id: 'r1',
          quantity: 200,
          ingredientProduct: { id: 'a', stock: 1000, cost: '0.004' },
        },
        {
          id: 'r2',
          quantity: 100,
          ingredientProduct: { id: 'b', stock: 250, cost: '0.01' },
        },
      ]);
      const r = await service.getRecipe('u', 'dish');
      expect(r.estimatedCost).toBe(1.8);
      expect(r.producible).toBe(2);
    });

    it('no deja borrar un insumo que está en una receta', async () => {
      mockPrismaService.productRecipeItem.count.mockResolvedValue(1);
      await expect(service.deleteProduct('u', 'dish')).rejects.toBeInstanceOf(
        ConflictException
      );
    });
  });

  describe('Bulk actions', () => {
    const userId = 'user-123';
    const productIds = ['prod-1', 'prod-2', 'prod-3'];

    beforeEach(() => {
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        id: 'commerce-123',
      });
    });

    describe('bloqueo por estado de cuenta vencido', () => {
      const overdue = () =>
        mockPlanLimitsService.assertCanPublish.mockRejectedValueOnce(
          new ForbiddenException('Tienes un estado de cuenta vencido.')
        );

      beforeEach(() => {
        mockPrismaService.commerce.findUnique.mockResolvedValue({
          userId: 'owner-1',
        });
      });

      it('no deja reactivar en bloque con deuda vencida y verifica al dueño del comercio', async () => {
        overdue();
        await expect(
          service.bulkToggleStatus(userId, productIds, true)
        ).rejects.toBeInstanceOf(ForbiddenException);
        expect(mockPlanLimitsService.assertCanPublish).toHaveBeenCalledWith(
          'owner-1'
        );
        expect(mockPrismaService.product.updateMany).not.toHaveBeenCalled();
      });

      it('desactivar en bloque no exige estar al día', async () => {
        mockPrismaService.product.updateMany.mockResolvedValue({ count: 1 });
        await service.bulkToggleStatus(userId, productIds, false);
        expect(mockPlanLimitsService.assertCanPublish).not.toHaveBeenCalled();
      });

      it('no deja volver a poner a la venta un producto pausado por deuda', async () => {
        overdue();
        mockPrismaService.product.findUnique.mockResolvedValue({
          id: 'p-1',
          commerceId: 'commerce-123',
          status: 'AVAILABLE',
        });
        await expect(
          service.updateProduct(userId, 'p-1', { forSale: true } as any)
        ).rejects.toBeInstanceOf(ForbiddenException);
        expect(mockPrismaService.product.update).not.toHaveBeenCalled();
      });
    });

    describe('bulkToggleStatus', () => {
      it('sets AVAILABLE for all matching products when activating', async () => {
        mockPrismaService.product.findMany.mockResolvedValue([
          { id: 'prod-1', stock: 20, minStock: 5, isBundle: false },
          { id: 'prod-2', stock: 0, minStock: 5, isBundle: false },
          { id: 'prod-3', stock: 3, minStock: 5, isBundle: false },
        ]);

        const result = await service.bulkToggleStatus(userId, productIds, true);

        // El estado sale del stock real, no se fuerza AVAILABLE.
        const statuses = mockPrismaService.product.update.mock.calls.map(
          (c) => [c[0].where.id, c[0].data.status]
        );
        expect(statuses).toEqual([
          ['prod-1', 'AVAILABLE'],
          ['prod-2', 'OUT_OF_STOCK'],
          ['prod-3', 'LOW_STOCK'],
        ]);
        expect(result).toEqual({ updated: 3 });
      });

      it('sets UNAVAILABLE for all matching products when deactivating', async () => {
        mockPrismaService.product.updateMany.mockResolvedValue({ count: 2 });

        const result = await service.bulkToggleStatus(
          userId,
          productIds,
          false
        );

        expect(mockPrismaService.product.updateMany).toHaveBeenCalledWith({
          where: { id: { in: productIds }, commerceId: 'commerce-123' },
          data: { status: 'UNAVAILABLE' },
        });
        expect(result).toEqual({ updated: 2 });
      });

      it('scopes the update to commerceId — ids from another commerce are silently ignored by the where clause', async () => {
        // No se valida ownership uno por uno a propósito (ver comentario en
        // el service): updateMany con commerceId en el where ya garantiza
        // que un id ajeno nunca matchea ninguna fila. count refleja cuántos
        // de los ids enviados realmente pertenecían al comercio.
        mockPrismaService.product.findMany.mockResolvedValue([
          { id: 'prod-1', stock: 20, minStock: 5, isBundle: false },
        ]);

        const result = await service.bulkToggleStatus(
          userId,
          ['prod-1', 'prod-ajeno'],
          true
        );

        expect(result).toEqual({ updated: 1 });
      });
    });

    describe('bulkDelete', () => {
      it('deletes all matching products scoped to the commerce', async () => {
        mockPrismaService.product.deleteMany.mockResolvedValue({ count: 3 });

        const result = await service.bulkDelete(userId, productIds);

        expect(mockPrismaService.product.deleteMany).toHaveBeenCalledWith({
          where: { id: { in: productIds }, commerceId: 'commerce-123' },
        });
        expect(result).toEqual({ deleted: 3 });
      });

      it('rechaza borrar productos que son componentes de un pack', async () => {
        mockPrismaService.productBundleItem.count.mockResolvedValue(1);
        await expect(
          service.bulkDelete(userId, productIds)
        ).rejects.toBeInstanceOf(ConflictException);
        expect(mockPrismaService.product.deleteMany).not.toHaveBeenCalled();
      });
    });

    describe('bulkMoveCategory', () => {
      it('moves all matching products to the target category after verifying its ownership', async () => {
        mockPrismaService.category.findUnique.mockResolvedValue({
          id: 'cat-456',
          commerceId: 'commerce-123',
        });
        mockPrismaService.product.updateMany.mockResolvedValue({ count: 3 });

        const result = await service.bulkMoveCategory(
          userId,
          productIds,
          'cat-456'
        );

        expect(mockPrismaService.category.findUnique).toHaveBeenCalledWith({
          where: { id: 'cat-456' },
        });
        expect(mockPrismaService.product.updateMany).toHaveBeenCalledWith({
          where: { id: { in: productIds }, commerceId: 'commerce-123' },
          data: { categoryId: 'cat-456' },
        });
        expect(result).toEqual({ updated: 3 });
      });

      it('rejects moving products into a category owned by another commerce', async () => {
        mockPrismaService.category.findUnique.mockResolvedValue({
          id: 'cat-456',
          commerceId: 'other-commerce',
        });

        await expect(
          service.bulkMoveCategory(userId, productIds, 'cat-456')
        ).rejects.toBeInstanceOf(Error);
        expect(mockPrismaService.product.updateMany).not.toHaveBeenCalled();
      });

      it('rejects moving products into a category that does not exist', async () => {
        mockPrismaService.category.findUnique.mockResolvedValue(null);

        await expect(
          service.bulkMoveCategory(userId, productIds, 'missing-cat')
        ).rejects.toBeInstanceOf(Error);
        expect(mockPrismaService.product.updateMany).not.toHaveBeenCalled();
      });
    });

    describe('reorderCategories', () => {
      it('assigns sortOrder = array index to each category, in the given order', async () => {
        mockPrismaService.category.findMany
          .mockResolvedValueOnce([
            { id: 'cat-2' },
            { id: 'cat-1' },
            { id: 'cat-3' },
          ]) // ownership check
          .mockResolvedValueOnce([]); // getCategories() al final
        mockPrismaService.category.update.mockResolvedValue({});

        await service.reorderCategories(userId, ['cat-2', 'cat-1', 'cat-3']);

        expect(mockPrismaService.category.update).toHaveBeenNthCalledWith(1, {
          where: { id: 'cat-2' },
          data: { sortOrder: 0 },
        });
        expect(mockPrismaService.category.update).toHaveBeenNthCalledWith(2, {
          where: { id: 'cat-1' },
          data: { sortOrder: 1 },
        });
        expect(mockPrismaService.category.update).toHaveBeenNthCalledWith(3, {
          where: { id: 'cat-3' },
          data: { sortOrder: 2 },
        });
      });

      it('rejects if any category id does not belong to the commerce', async () => {
        mockPrismaService.category.findMany.mockResolvedValueOnce([
          { id: 'cat-1' },
        ]); // solo 1 de 2 pertenece

        await expect(
          service.reorderCategories(userId, ['cat-1', 'cat-ajena'])
        ).rejects.toBeInstanceOf(Error);
        expect(mockPrismaService.category.update).not.toHaveBeenCalled();
      });
    });

    describe('reorderProducts', () => {
      it('assigns sortOrder = array index when all products share the same category', async () => {
        mockPrismaService.product.findMany
          .mockResolvedValueOnce([
            { id: 'prod-2', categoryId: 'cat-1' },
            { id: 'prod-1', categoryId: 'cat-1' },
            { id: 'prod-3', categoryId: 'cat-1' },
          ]) // ownership + same-category check
          .mockResolvedValueOnce([]); // findMany final de retorno
        mockPrismaService.product.update.mockResolvedValue({});

        await service.reorderProducts(userId, ['prod-2', 'prod-1', 'prod-3']);

        expect(mockPrismaService.product.update).toHaveBeenNthCalledWith(1, {
          where: { id: 'prod-2' },
          data: { sortOrder: 0 },
        });
        expect(mockPrismaService.product.update).toHaveBeenNthCalledWith(2, {
          where: { id: 'prod-1' },
          data: { sortOrder: 1 },
        });
        expect(mockPrismaService.product.update).toHaveBeenNthCalledWith(3, {
          where: { id: 'prod-3' },
          data: { sortOrder: 2 },
        });
      });

      it('rejects if any product id does not belong to the commerce', async () => {
        mockPrismaService.product.findMany.mockResolvedValueOnce([
          { id: 'prod-1', categoryId: 'cat-1' },
        ]);

        await expect(
          service.reorderProducts(userId, ['prod-1', 'prod-ajeno'])
        ).rejects.toBeInstanceOf(Error);
        expect(mockPrismaService.product.update).not.toHaveBeenCalled();
      });

      it('rejects reordering products that span more than one category', async () => {
        // El drag-and-drop en menu.vue reordena DENTRO de una sección —
        // mezclar categorías indicaría un bug de frontend o un payload manipulado.
        mockPrismaService.product.findMany.mockResolvedValueOnce([
          { id: 'prod-1', categoryId: 'cat-1' },
          { id: 'prod-2', categoryId: 'cat-2' },
        ]);

        await expect(
          service.reorderProducts(userId, ['prod-1', 'prod-2'])
        ).rejects.toBeInstanceOf(Error);
        expect(mockPrismaService.product.update).not.toHaveBeenCalled();
      });
    });
  });
});
