import { Test, TestingModule } from '@nestjs/testing';
import {
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import { SuppliersService } from '../../domains/operations/suppliers/suppliers.service';
import { PrismaService } from '../../prisma/prisma.service';
import { EXCHANGE_RATES_FACADE } from '../../domains/money/exchange-rates/exchange-rates.facade';
import { NotificationsService } from '../../domains/engagement/notifications/notifications.service';
import { AlertEngineService } from '../../domains/operations/alert-engine/alert-engine.service';
import { money } from '../money-matcher';

describe('SuppliersService', () => {
  let service: SuppliersService;

  const mockPrismaService = {
    supplier: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    product: {
      findFirst: jest.fn(),
    },
    purchase: { findMany: jest.fn().mockResolvedValue([]) },
    accountPayable: {
      count: jest.fn().mockResolvedValue(0),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    supplierQuote: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
  };

  const mockExchangeRatesService = {
    resolveRateToUsd: jest.fn(),
  };

  const mockNotificationsService = {
    notifySupplierPriceChange: jest.fn(),
  };

  const mockAlertEngineService = {
    shouldFire: jest.fn(),
  };

  const mockI18nService = {
    t: jest.fn((key: string) => key),
  };

  const commerceId = 'commerce-1';

  beforeEach(async () => {
    jest.clearAllMocks();
    mockNotificationsService.notifySupplierPriceChange.mockResolvedValue(
      undefined
    );
    mockAlertEngineService.shouldFire.mockResolvedValue(false);
    // checkSupplierPriceChange() vuelve a consultar la cotización anterior
    // tras crear una — default a "sin cotización previa" salvo que un test lo sobreescriba.
    mockPrismaService.supplierQuote.findFirst.mockResolvedValue(null);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SuppliersService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: EXCHANGE_RATES_FACADE, useValue: mockExchangeRatesService },
        { provide: NotificationsService, useValue: mockNotificationsService },
        { provide: AlertEngineService, useValue: mockAlertEngineService },
        { provide: I18nService, useValue: mockI18nService },
      ],
    }).compile();

    service = module.get<SuppliersService>(SuppliersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('throws ConflictException when a supplier with the same name exists for the commerce', async () => {
      mockPrismaService.supplier.findFirst.mockResolvedValue({ id: 'sup-1' });

      await expect(
        service.create(commerceId, { name: 'Distribuidora ABC' } as any)
      ).rejects.toThrow(ConflictException);
      expect(mockPrismaService.supplier.create).not.toHaveBeenCalled();
    });

    it('creates the supplier scoped to the commerce', async () => {
      mockPrismaService.supplier.findFirst.mockResolvedValue(null);
      mockPrismaService.supplier.create.mockResolvedValue({
        id: 'sup-1',
        name: 'Distribuidora ABC',
      });

      await service.create(commerceId, { name: 'Distribuidora ABC' } as any);

      expect(mockPrismaService.supplier.create).toHaveBeenCalledWith({
        data: { name: 'Distribuidora ABC', commerceId },
      });
    });
  });

  describe('directorio con cifras', () => {
    it('agrega compras de 12 meses y deuda pendiente por proveedor', async () => {
      mockPrismaService.supplier.findMany.mockResolvedValue([
        { id: 'sup-1', name: 'A', commerceId },
        { id: 'sup-2', name: 'B', commerceId },
      ]);
      mockPrismaService.purchase.findMany.mockResolvedValue([
        {
          supplierId: 'sup-1',
          quantity: 10,
          unitCostUsd: 2,
          purchasedAt: new Date('2026-11-01'),
        },
        {
          supplierId: 'sup-1',
          quantity: 5,
          unitCostUsd: 4,
          purchasedAt: new Date('2026-12-01'),
        },
      ]);
      mockPrismaService.accountPayable.groupBy.mockResolvedValue([
        { supplierId: 'sup-2', _sum: { amountUsd: 75 }, _count: { _all: 1 } },
      ]);

      const result = await service.findAll(commerceId);

      expect(result[0].stats).toMatchObject({
        purchasesCount12m: 2,
        totalPurchasedUsd12m: 40,
        pendingPayablesUsd: 0,
      });
      expect(result[0].stats.lastPurchaseAt).toEqual(new Date('2026-12-01'));
      expect(result[1].stats).toMatchObject({
        purchasesCount12m: 0,
        pendingPayablesUsd: 75,
        pendingPayablesCount: 1,
      });
    });

    it('nombre duplicado se compara sin distinguir mayúsculas', async () => {
      mockPrismaService.supplier.findFirst.mockResolvedValue({ id: 'otro' });
      await expect(
        service.create(commerceId, { name: '  distribuidora abc ' } as any)
      ).rejects.toThrow('suppliers.name_taken');
      expect(mockPrismaService.supplier.findFirst).toHaveBeenCalledWith({
        where: {
          name: { equals: 'distribuidora abc', mode: 'insensitive' },
          commerceId,
        },
      });
    });
  });

  describe('findOne / remove', () => {
    it('throws NotFoundException when the supplier does not belong to the commerce', async () => {
      mockPrismaService.supplier.findFirst.mockResolvedValue(null);

      await expect(service.findOne('sup-1', commerceId)).rejects.toThrow(
        NotFoundException
      );
    });

    it('no elimina un proveedor al que todavía se le debe', async () => {
      mockPrismaService.supplier.findFirst.mockResolvedValue({
        id: 'sup-1',
        commerceId,
        name: 'Distribuidora ABC',
      });
      mockPrismaService.accountPayable.count.mockResolvedValueOnce(2);
      mockPrismaService.supplier.delete.mockClear();

      await expect(service.remove('sup-1', commerceId)).rejects.toThrow(
        'suppliers.has_pending_payables'
      );
      expect(mockPrismaService.supplier.delete).not.toHaveBeenCalled();
    });

    it('deletes only after confirming ownership', async () => {
      mockPrismaService.supplier.findFirst.mockResolvedValue({
        id: 'sup-1',
        commerceId,
        name: 'Distribuidora ABC',
      });

      await service.remove('sup-1', commerceId);

      expect(mockPrismaService.supplier.delete).toHaveBeenCalledWith({
        where: { id: 'sup-1' },
      });
    });
  });

  describe('createQuote', () => {
    const dto = { productId: 'prod-1', price: 100, currencyCode: 'usd' };

    it('throws NotFoundException when supplier does not belong to commerce', async () => {
      mockPrismaService.supplier.findFirst.mockResolvedValue(null);

      await expect(
        service.createQuote('sup-1', commerceId, dto as any)
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when product does not belong to commerce', async () => {
      mockPrismaService.supplier.findFirst.mockResolvedValue({
        id: 'sup-1',
        commerceId,
        name: 'Distribuidora ABC',
      });
      mockPrismaService.product.findFirst.mockResolvedValue(null);

      await expect(
        service.createQuote('sup-1', commerceId, dto as any)
      ).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException when the exchange rate cannot be resolved', async () => {
      mockPrismaService.supplier.findFirst.mockResolvedValue({
        id: 'sup-1',
        commerceId,
        name: 'Distribuidora ABC',
      });
      mockPrismaService.product.findFirst.mockResolvedValue({
        id: 'prod-1',
        commerceId,
      });
      mockExchangeRatesService.resolveRateToUsd.mockResolvedValue(null);

      await expect(
        service.createQuote('sup-1', commerceId, {
          ...dto,
          currencyCode: 'ves',
        } as any)
      ).rejects.toThrow(BadRequestException);
      expect(mockPrismaService.supplierQuote.create).not.toHaveBeenCalled();
    });

    it('converts price to USD using the resolved rate and stores an immutable snapshot', async () => {
      mockPrismaService.supplier.findFirst.mockResolvedValue({
        id: 'sup-1',
        commerceId,
        name: 'Distribuidora ABC',
      });
      mockPrismaService.product.findFirst.mockResolvedValue({
        id: 'prod-1',
        commerceId,
      });
      mockExchangeRatesService.resolveRateToUsd.mockResolvedValue({
        rateToUsd: 40,
        source: 'BCV_SCRAPING',
      });
      mockPrismaService.supplierQuote.create.mockResolvedValue({
        id: 'quote-1',
      });

      await service.createQuote('sup-1', commerceId, {
        ...dto,
        currencyCode: 'ves',
        price: 4000,
      } as any);

      expect(mockPrismaService.supplierQuote.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            currencyCode: 'VES',
            exchangeRateValue: 40,
            priceUsd: money(100),
          }),
        })
      );
    });

    it('fires SUPPLIER_PRICE_CHANGE when the Alert Engine says the increase crosses the threshold', async () => {
      mockPrismaService.supplier.findFirst.mockResolvedValue({
        id: 'sup-1',
        commerceId,
        name: 'Distribuidora ABC',
      });
      mockPrismaService.product.findFirst.mockResolvedValue({
        id: 'prod-1',
        commerceId,
        name: 'Aceite 1L',
      });
      mockExchangeRatesService.resolveRateToUsd.mockResolvedValue({
        rateToUsd: 1,
      });
      mockPrismaService.supplierQuote.create.mockResolvedValue({
        id: 'quote-new',
      });
      // Cotización anterior a $100, la nueva es $112 -> +12%.
      mockPrismaService.supplierQuote.findFirst.mockResolvedValue({
        id: 'quote-old',
        priceUsd: 100,
      });
      mockAlertEngineService.shouldFire.mockResolvedValue(true);

      await service.createQuote('sup-1', commerceId, {
        ...dto,
        price: 112,
      } as any);
      await new Promise(process.nextTick); // deja correr el .catch(() => {}) fire-and-forget

      expect(mockAlertEngineService.shouldFire).toHaveBeenCalledWith(
        commerceId,
        'SUPPLIER_PRICE_CHANGE',
        expect.closeTo(12, 1)
      );
      expect(
        mockNotificationsService.notifySupplierPriceChange
      ).toHaveBeenCalledWith(
        commerceId,
        'Distribuidora ABC',
        'Aceite 1L',
        expect.closeTo(12, 1),
        30
      );
    });

    it('does not fire SUPPLIER_PRICE_CHANGE when there is no previous quote to compare against', async () => {
      mockPrismaService.supplier.findFirst.mockResolvedValue({
        id: 'sup-1',
        commerceId,
        name: 'Distribuidora ABC',
      });
      mockPrismaService.product.findFirst.mockResolvedValue({
        id: 'prod-1',
        commerceId,
        name: 'Aceite 1L',
      });
      mockExchangeRatesService.resolveRateToUsd.mockResolvedValue({
        rateToUsd: 1,
      });
      mockPrismaService.supplierQuote.create.mockResolvedValue({
        id: 'quote-new',
      });
      mockPrismaService.supplierQuote.findFirst.mockResolvedValue(null);

      await service.createQuote('sup-1', commerceId, dto as any);
      await new Promise(process.nextTick);

      // La base excluye cotizaciones en 0 (no se puede medir % contra 0).
      expect(mockPrismaService.supplierQuote.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ priceUsd: { gt: 0 } }),
        })
      );
      expect(mockAlertEngineService.shouldFire).not.toHaveBeenCalled();
      expect(
        mockNotificationsService.notifySupplierPriceChange
      ).not.toHaveBeenCalled();
    });

    it('does not let a notification failure break quote creation', async () => {
      mockPrismaService.supplier.findFirst.mockResolvedValue({
        id: 'sup-1',
        commerceId,
        name: 'Distribuidora ABC',
      });
      mockPrismaService.product.findFirst.mockResolvedValue({
        id: 'prod-1',
        commerceId,
        name: 'Aceite 1L',
      });
      mockExchangeRatesService.resolveRateToUsd.mockResolvedValue({
        rateToUsd: 1,
      });
      mockPrismaService.supplierQuote.create.mockResolvedValue({
        id: 'quote-new',
      });
      mockPrismaService.supplierQuote.findFirst.mockResolvedValue({
        id: 'quote-old',
        priceUsd: 100,
      });
      mockAlertEngineService.shouldFire.mockResolvedValue(true);
      mockNotificationsService.notifySupplierPriceChange.mockRejectedValue(
        new Error('gateway down')
      );

      const result = await service.createQuote('sup-1', commerceId, {
        ...dto,
        price: 112,
      } as any);
      await new Promise(process.nextTick);

      expect(result).toEqual({ id: 'quote-new' });
    });
  });

  describe('compareForProduct', () => {
    it('throws NotFoundException when the product does not belong to the commerce', async () => {
      mockPrismaService.product.findFirst.mockResolvedValue(null);

      await expect(
        service.compareForProduct('prod-1', commerceId)
      ).rejects.toThrow(NotFoundException);
    });

    it('sorts suppliers by price and flags the cheapest one', async () => {
      mockPrismaService.product.findFirst.mockResolvedValue({
        id: 'prod-1',
        name: 'Aceite 1L',
      });
      mockPrismaService.supplierQuote.findMany.mockResolvedValue([
        {
          id: 'q2',
          supplierId: 'sup-2',
          priceUsd: 9,
          leadTimeDays: 6,
          available: true,
          quotedAt: new Date(),
          supplier: { id: 'sup-2', name: 'Proveedor B' },
        },
        {
          id: 'q1',
          supplierId: 'sup-1',
          priceUsd: 10,
          leadTimeDays: 2,
          available: true,
          quotedAt: new Date(),
          supplier: { id: 'sup-1', name: 'Proveedor A' },
        },
      ]);

      const result = await service.compareForProduct('prod-1', commerceId);

      expect(result.quotes.map((q) => q.supplierId)).toEqual([
        'sup-2',
        'sup-1',
      ]);
      expect(result.cheapestSupplierId).toBe('sup-2');
    });

    it('el más barato recomendado tiene que estar disponible', async () => {
      mockPrismaService.product.findFirst.mockResolvedValue({
        id: 'prod-1',
        name: 'Aceite 1L',
      });
      mockPrismaService.supplierQuote.findMany.mockResolvedValue([
        {
          id: 'q1',
          supplierId: 'sup-1',
          priceUsd: 5,
          leadTimeDays: 1,
          available: false,
          quotedAt: new Date(),
          supplier: { id: 'sup-1', name: 'Agotado' },
        },
        {
          id: 'q2',
          supplierId: 'sup-2',
          priceUsd: 9,
          leadTimeDays: 3,
          available: true,
          quotedAt: new Date(),
          supplier: { id: 'sup-2', name: 'Con stock' },
        },
      ]);

      const result = await service.compareForProduct('prod-1', commerceId);

      expect(result.cheapestSupplierId).toBe('sup-2');
      expect(result.quotes[0].supplierId).toBe('sup-2');
    });

    it('computes the price change % against the previous quote within the lookback window', async () => {
      const now = new Date();
      const tenDaysAgo = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);

      mockPrismaService.product.findFirst.mockResolvedValue({
        id: 'prod-1',
        name: 'Aceite 1L',
      });
      mockPrismaService.supplierQuote.findMany.mockResolvedValue([
        {
          id: 'q-new',
          supplierId: 'sup-1',
          priceUsd: 11.2,
          leadTimeDays: 3,
          available: true,
          quotedAt: now,
          supplier: { id: 'sup-1', name: 'Proveedor A' },
        },
        {
          id: 'q-old',
          supplierId: 'sup-1',
          priceUsd: 10,
          leadTimeDays: 3,
          available: true,
          quotedAt: tenDaysAgo,
          supplier: { id: 'sup-1', name: 'Proveedor A' },
        },
      ]);

      const result = await service.compareForProduct('prod-1', commerceId);

      expect(result.quotes[0].priceChangePct).toBeCloseTo(12, 0);
      expect(result.quotes[0].priceChangeLookbackDays).toBe(30);
    });

    it('returns null price change when there is no earlier quote to compare against', async () => {
      mockPrismaService.product.findFirst.mockResolvedValue({
        id: 'prod-1',
        name: 'Aceite 1L',
      });
      mockPrismaService.supplierQuote.findMany.mockResolvedValue([
        {
          id: 'q1',
          supplierId: 'sup-1',
          priceUsd: 10,
          leadTimeDays: 3,
          available: true,
          quotedAt: new Date(),
          supplier: { id: 'sup-1', name: 'Proveedor A' },
        },
      ]);

      const result = await service.compareForProduct('prod-1', commerceId);

      expect(result.quotes[0].priceChangePct).toBeNull();
    });

    const quote = (id: string, priceUsd: number | string, daysAgo: number) => ({
      id,
      supplierId: 'sup-1',
      priceUsd,
      leadTimeDays: 3,
      available: true,
      quotedAt: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000),
      supplier: { id: 'sup-1', name: 'Proveedor A' },
    });

    it('mide la variación contra la cotización MÁS ANTIGUA de la ventana, no la anterior inmediata', async () => {
      mockPrismaService.product.findFirst.mockResolvedValue({
        id: 'prod-1',
        name: 'Aceite 1L',
      });
      // desc: 12 hoy, 11 hace 5 días, 10 hace 20 días → +20% en el período
      mockPrismaService.supplierQuote.findMany.mockResolvedValue([
        quote('q3', 12, 0),
        quote('q2', 11, 5),
        quote('q1', 10, 20),
      ]);

      const result = await service.compareForProduct('prod-1', commerceId);

      expect(result.quotes[0].priceChangePct).toBe(20);
    });

    it('ignora una cotización base en 0 y usa la última con precio real', async () => {
      mockPrismaService.product.findFirst.mockResolvedValue({
        id: 'prod-1',
        name: 'Aceite 1L',
      });
      mockPrismaService.supplierQuote.findMany.mockResolvedValue([
        quote('q3', '12.5', 0),
        quote('q2', '10', 5),
        quote('q1', '0', 20), // error de carga: no es base válida
      ]);

      const result = await service.compareForProduct('prod-1', commerceId);

      expect(result.quotes[0].priceChangePct).toBe(25);
      expect(result.quotes[0].priceChangeLookbackDays).toBe(30);
    });

    it('sin base válida, variación y días quedan en null juntos', async () => {
      mockPrismaService.product.findFirst.mockResolvedValue({
        id: 'prod-1',
        name: 'Aceite 1L',
      });
      mockPrismaService.supplierQuote.findMany.mockResolvedValue([
        quote('q2', 12, 0),
        quote('q1', 0, 5),
      ]);

      const result = await service.compareForProduct('prod-1', commerceId);

      expect(result.quotes[0].priceChangePct).toBeNull();
      expect(result.quotes[0].priceChangeLookbackDays).toBeNull();
    });
  });
});
