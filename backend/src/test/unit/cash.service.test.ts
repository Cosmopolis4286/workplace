import { Test, TestingModule } from '@nestjs/testing';
import { CashService } from '../../domains/operations/cash/cash.service';
import { PrismaService } from '../../prisma/prisma.service';
import { CommerceResolverService } from '../../common/commerce-resolver/commerce-resolver.service';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import { money } from '../money-matcher';

describe('CashService', () => {
  let service: CashService;

  const mockPrismaService = {
    cashSession: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    cashMovement: {
      create: jest.fn(),
      groupBy: jest.fn(),
    },
    order: {
      aggregate: jest.fn(),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    counterSale: { groupBy: jest.fn().mockResolvedValue([]) },
    $queryRaw: jest.fn().mockResolvedValue([]),
    $transaction: jest.fn((callback: (tx: any) => unknown) =>
      callback(mockPrismaService)
    ),
  };

  const I18N_MESSAGES: Record<string, string> = {
    'cash.session.already_open': 'Ya hay una sesión de caja abierta',
    'cash.session.no_open_session': 'No hay una sesión de caja abierta',
    'cash.session.not_found': 'Sesión de caja no encontrada',
  };
  const mockI18nService = {
    t: jest.fn((key: string) => I18N_MESSAGES[key] ?? key),
  };

  const commerceId = 'commerce-123';

  beforeEach(async () => {
    jest.clearAllMocks();
    mockPrismaService.counterSale.groupBy.mockResolvedValue([]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CashService,
        { provide: PrismaService, useValue: mockPrismaService },
        {
          provide: CommerceResolverService,
          useValue: { resolve: jest.fn(), resolveOrCreate: jest.fn() },
        },
        { provide: I18nService, useValue: mockI18nService },
      ],
    }).compile();

    service = module.get<CashService>(CashService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('open', () => {
    it('creates a session when none is open', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue(null);
      mockPrismaService.cashSession.create.mockResolvedValue({
        id: 'session-1',
        status: 'OPEN',
        openingAmount: 100,
        commerceId,
      });

      const result = await service.open(commerceId, 'Cajero Demo', {
        openingAmount: 100,
      });

      expect(result).toMatchObject({ id: 'session-1', status: 'OPEN' });
      expect(mockPrismaService.cashSession.create).toHaveBeenCalledWith({
        data: {
          commerceId,
          openedBy: 'Cajero Demo',
          openingAmount: 100,
          openingAmountVes: 0,
          notes: undefined,
        },
      });
    });

    it('rejects opening a second session while one is already open', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue({
        id: 'existing',
        status: 'OPEN',
      });

      await expect(
        service.open(commerceId, 'Cajero Demo', { openingAmount: 50 })
      ).rejects.toThrow(ConflictException);
      expect(mockPrismaService.cashSession.create).not.toHaveBeenCalled();
    });
  });

  describe('close', () => {
    const openSession = {
      id: 'session-1',
      commerceId,
      openingAmount: 100,
      openedAt: new Date('2026-07-03T10:00:00Z'),
    };

    it('throws when there is no open session', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue(null);

      await expect(
        service.close(commerceId, 'Cajero Demo', { countedAmount: 100 })
      ).rejects.toThrow(NotFoundException);
    });

    it('computes expected amount and a negative difference (faltante)', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue(openSession);
      mockPrismaService.order.aggregate.mockResolvedValue({
        _sum: { total: 50 },
        _count: 2,
      });
      mockPrismaService.cashMovement.groupBy.mockResolvedValue([
        { type: 'WITHDRAWAL', _sum: { amount: 20 } },
      ]);
      mockPrismaService.cashSession.update.mockImplementation(
        ({ data }: any) => ({
          id: openSession.id,
          ...data,
        })
      );

      // esperado = 100 (apertura) + 50 (ventas efectivo) - 20 (retiro) = 130
      const result = await service.close(commerceId, 'Cajero Demo', {
        countedAmount: 125,
      });

      expect(result.expectedAmount).toBe(130);
      expect(result.difference).toEqual(money(-5)); // faltante de 5
      expect(result.status).toBe('CLOSED');
    });

    it('arquea los bolívares aparte: apertura + ventas en efectivo Bs vs lo contado', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue({
        ...openSession,
        openingAmountVes: 1000,
      });
      mockPrismaService.order.aggregate.mockResolvedValue({
        _sum: { total: 0 },
        _count: 0,
      });
      mockPrismaService.cashMovement.groupBy.mockResolvedValue([]);
      mockPrismaService.counterSale.groupBy.mockResolvedValue([
        {
          currency: 'VES',
          paymentMethod: 'CASH',
          _sum: { total: 2500 },
          _count: 4,
        },
        {
          currency: 'VES',
          paymentMethod: 'PAGO_MOVIL',
          _sum: { total: 900 },
          _count: 1,
        },
      ]);
      mockPrismaService.cashSession.update.mockImplementation(
        ({ data }: any) => ({
          id: openSession.id,
          ...data,
        })
      );
      const r = await service.close(commerceId, 'Cajero', {
        countedAmount: 100,
        countedAmountVes: 3400,
      });
      // esperado Bs = 1000 + 2500 (el Pago Móvil no es efectivo) = 3500
      expect(Number(r.expectedAmountVes)).toBe(3500);
      expect(Number(r.differenceVes)).toBe(-100);
    });

    it('sin contar bolívares no se guarda arqueo en Bs', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue(openSession);
      mockPrismaService.order.aggregate.mockResolvedValue({
        _sum: { total: 0 },
        _count: 0,
      });
      mockPrismaService.cashMovement.groupBy.mockResolvedValue([]);
      mockPrismaService.cashSession.update.mockImplementation(
        ({ data }: any) => ({
          id: openSession.id,
          ...data,
        })
      );
      const r = await service.close(commerceId, 'Cajero', {
        countedAmount: 100,
      });
      expect(r.countedAmountVes).toBeUndefined();
      expect(r.differenceVes).toBeUndefined();
    });

    it('computes a positive difference (sobrante) when counted exceeds expected', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue(openSession);
      mockPrismaService.order.aggregate.mockResolvedValue({
        _sum: { total: 0 },
        _count: 0,
      });
      mockPrismaService.cashMovement.groupBy.mockResolvedValue([]);
      mockPrismaService.cashSession.update.mockImplementation(
        ({ data }: any) => ({
          id: openSession.id,
          ...data,
        })
      );

      // esperado = 100 (apertura) + 0 ventas - 0 movimientos = 100
      const result = await service.close(commerceId, 'Cajero Demo', {
        countedAmount: 110,
      });

      expect(result.expectedAmount).toBe(100);
      expect(result.difference).toEqual(money(10)); // sobrante de 10
    });

    it('cuadra al centavo aunque las ventas en Float traigan ruido', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue({
        ...openSession,
        openingAmount: '0.10',
      });
      // Suma Float de ventas 0.1 + 0.2 tal como la devuelve Postgres.
      mockPrismaService.order.aggregate.mockResolvedValue({
        _sum: { total: 0.1 + 0.2 },
        _count: 2,
      });
      mockPrismaService.cashMovement.groupBy.mockResolvedValue([
        { type: 'INCOME', _sum: { amount: '0.05' } },
        { type: 'WITHDRAWAL', _sum: { amount: '0.15' } },
      ]);
      mockPrismaService.cashSession.update.mockImplementation(
        ({ data }: any) => ({ id: openSession.id, ...data })
      );

      // esperado = 0.10 + 0.30 + 0.05 - 0.15 = 0.30; con Float daba 0.30000000000000004
      const result = await service.close(commerceId, 'Cajero Demo', {
        countedAmount: 0.3,
      });

      expect(result.expectedAmount).toBe(0.3);
      expect(result.difference).toEqual(money(0));
    });
  });

  describe('addMovement', () => {
    it('throws when there is no open session', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue(null);

      await expect(
        service.addMovement(commerceId, {
          type: 'WITHDRAWAL',
          amount: 10,
          reason: 'test',
        })
      ).rejects.toThrow(NotFoundException);
    });

    it('creates the movement scoped to the open session and commerce', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue({
        id: 'session-1',
        commerceId,
      });
      mockPrismaService.cashMovement.create.mockResolvedValue({ id: 'mov-1' });

      await service.addMovement(commerceId, {
        type: 'INCOME',
        amount: 30,
        reason: 'Ajuste',
      });

      expect(mockPrismaService.cashMovement.create).toHaveBeenCalledWith({
        data: {
          commerceId,
          sessionId: 'session-1',
          type: 'INCOME',
          amount: 30,
          currency: 'USD',
          reason: 'Ajuste',
        },
      });
    });
  });

  describe('movimientos en bolívares', () => {
    const openVes = {
      id: 'session-1',
      commerceId,
      openingAmount: 100,
      openingAmountVes: 1000,
      openedAt: new Date('2026-07-03T10:00:00Z'),
    };

    it('un ingreso y una salida en Bs entran al esperado en Bs, no al de dólares', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue(openVes);
      mockPrismaService.order.aggregate.mockResolvedValue({
        _sum: { total: 0 },
        _count: 0,
      });
      mockPrismaService.cashMovement.groupBy.mockResolvedValue([
        { type: 'INCOME', currency: 'VES', _sum: { amount: 500 } },
        { type: 'WITHDRAWAL', currency: 'VES', _sum: { amount: 200 } },
        { type: 'WITHDRAWAL', currency: 'USD', _sum: { amount: 10 } },
      ]);
      mockPrismaService.cashSession.update.mockImplementation(
        ({ data }: any) => ({ id: 'session-1', ...data })
      );
      const r = await service.close(commerceId, 'Cajero', {
        countedAmount: 90,
        countedAmountVes: 1300,
      });
      expect(r.expectedAmount).toBe(90); // 100 − 10 USD
      expect(Number(r.expectedAmountVes)).toBe(1300); // 1000 + 500 − 200
      expect(Number(r.differenceVes)).toBe(0);
    });

    it('guarda la moneda del movimiento', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue(openVes);
      mockPrismaService.cashMovement.create.mockResolvedValue({ id: 'm' });
      await service.addMovement(commerceId, {
        type: 'INCOME',
        amount: 300,
        currency: 'VES',
        reason: 'Cambio',
      });
      expect(mockPrismaService.cashMovement.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ currency: 'VES', amount: 300 }),
      });
    });

    it('una salida en Bs mayor a los Bs en caja se rechaza aunque haya dólares', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue(openVes);
      mockPrismaService.order.aggregate.mockResolvedValue({
        _sum: { total: 0 },
        _count: 0,
      });
      mockPrismaService.cashMovement.groupBy.mockResolvedValue([]);
      await expect(
        service.addMovement(commerceId, {
          type: 'WITHDRAWAL',
          amount: 1500, // hay 1000 Bs (y 100 USD)
          currency: 'VES',
          reason: 'Pago',
        })
      ).rejects.toThrow('Bs 1500.00');
      expect(mockPrismaService.cashMovement.create).not.toHaveBeenCalled();
    });
  });

  describe('arqueo y salidas', () => {
    const open = {
      id: 'session-1',
      commerceId,
      openingAmount: 100,
      openedAt: new Date('2026-07-03T10:00:00Z'),
    };

    it('el efectivo esperado cuenta ventas ENTREGADAS durante la sesión, no pedidos pendientes', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue({
        ...open,
        movements: [],
      });
      mockPrismaService.order.aggregate.mockResolvedValue({
        _sum: { total: 0 },
        _count: 0,
      });
      mockPrismaService.cashMovement.groupBy.mockResolvedValue([]);
      await service.getCurrent(commerceId);
      expect(mockPrismaService.order.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            paymentMethod: 'CASH',
            status: 'DELIVERED',
            completedAt: { gte: open.openedAt },
          }),
        })
      );
    });

    it('las ventas de mostrador en efectivo (USD) suman al esperado; las de Bs y otros medios solo se informan', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue({
        ...open,
        movements: [],
      });
      mockPrismaService.order.aggregate.mockResolvedValue({
        _sum: { total: 20 },
        _count: 1,
      });
      mockPrismaService.cashMovement.groupBy.mockResolvedValue([]);
      mockPrismaService.counterSale.groupBy.mockResolvedValue([
        {
          currency: 'USD',
          paymentMethod: 'CASH',
          _sum: { total: 15 },
          _count: 3,
        },
        {
          currency: 'USD',
          paymentMethod: 'ZELLE',
          _sum: { total: 40 },
          _count: 1,
        },
        {
          currency: 'VES',
          paymentMethod: 'CASH',
          _sum: { total: 900 },
          _count: 2,
        },
      ]);
      const r: any = await service.getCurrent(commerceId);
      // 100 apertura + 20 pedidos + 15 mostrador USD
      expect(r.expectedAmount).toBe(135);
      expect(r.cashSalesTotal).toBe(35);
      expect(r.cashSalesCount).toBe(4);
      expect(r.counterSalesCash).toEqual({ total: 15, count: 3 });
      expect(r.counterSalesVes).toEqual({ total: 900, count: 2 });
      expect(r.otherSales).toContainEqual({
        method: 'ZELLE',
        total: 40,
        count: 1,
      });
      expect(
        mockPrismaService.counterSale.groupBy.mock.calls[0][0].where
      ).toEqual({ commerceId, soldAt: { gte: open.openedAt } });
    });

    it('applyLateCashSale suma la venta al esperado de la sesión cerrada donde se hizo', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue({
        id: 's9',
        expectedAmount: 100,
        countedAmount: 112,
        closingNotes: null,
      });
      mockPrismaService.cashSession.update.mockResolvedValue({});
      const soldAt = new Date('2026-07-03T12:00:00Z');
      await service.applyLateCashSale(
        mockPrismaService as any,
        commerceId,
        soldAt,
        12
      );
      expect(mockPrismaService.cashSession.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            commerceId,
            status: 'CLOSED',
            openedAt: { lte: soldAt },
            closedAt: { gte: soldAt },
          },
        })
      );
      const data = mockPrismaService.cashSession.update.mock.calls[0][0].data;
      expect(Number(data.expectedAmount)).toBe(112);
      expect(Number(data.difference)).toBe(0);
      expect(data.closingNotes).toContain('+12.00');
    });

    it('applyLateCashSale en Bs ajusta el arqueo en Bs solo si ese cierre lo contó', async () => {
      mockPrismaService.cashSession.update.mockResolvedValue({});
      mockPrismaService.cashSession.findFirst.mockResolvedValue({
        id: 's9',
        expectedAmountVes: 3500,
        countedAmountVes: 3600,
        closingNotes: null,
      });
      await service.applyLateCashSale(
        mockPrismaService as any,
        commerceId,
        new Date(),
        100,
        'VES'
      );
      const data = mockPrismaService.cashSession.update.mock.calls[0][0].data;
      expect(Number(data.expectedAmountVes)).toBe(3600);
      expect(Number(data.differenceVes)).toBe(0);
      expect(data.expectedAmount).toBeUndefined();

      mockPrismaService.cashSession.update.mockClear();
      mockPrismaService.cashSession.findFirst.mockResolvedValue({
        id: 's9',
        expectedAmountVes: null,
        countedAmountVes: null,
      });
      const r = await service.applyLateCashSale(
        mockPrismaService as any,
        commerceId,
        new Date(),
        100,
        'VES'
      );
      expect(r).toBeNull();
      expect(mockPrismaService.cashSession.update).not.toHaveBeenCalled();
    });

    it('applyLateCashSale no hace nada si la hora no cae en una sesión cerrada', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue(null);
      const r = await service.applyLateCashSale(
        mockPrismaService as any,
        commerceId,
        new Date(),
        5
      );
      expect(r).toBeNull();
      expect(mockPrismaService.cashSession.update).not.toHaveBeenCalled();
    });

    it('rechaza una salida mayor al efectivo en caja', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue(open);
      mockPrismaService.order.aggregate.mockResolvedValue({
        _sum: { total: 20 },
        _count: 1,
      });
      mockPrismaService.cashMovement.groupBy.mockResolvedValue([]);
      // en caja: 100 + 20 = 120
      await expect(
        service.addMovement(commerceId, {
          type: 'WITHDRAWAL',
          amount: 150,
          reason: 'Pago proveedor',
        })
      ).rejects.toThrow('supera el efectivo');
      expect(mockPrismaService.cashMovement.create).not.toHaveBeenCalled();
    });

    it('bloquea la fila de la sesión antes de validar y registrar la salida', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue(open);
      mockPrismaService.order.aggregate.mockResolvedValue({
        _sum: { total: 0 },
        _count: 0,
      });
      mockPrismaService.cashMovement.groupBy.mockResolvedValue([]);
      mockPrismaService.cashMovement.create.mockResolvedValue({ id: 'm1' });
      await service.addMovement(commerceId, {
        type: 'WITHDRAWAL',
        amount: 10,
        reason: 'Hielo',
      });
      expect(mockPrismaService.$queryRaw).toHaveBeenCalled();
      expect(mockPrismaService.cashMovement.create).toHaveBeenCalled();
    });

    it('si la sesión se cerró mientras esperaba el bloqueo, no registra el movimiento', async () => {
      mockPrismaService.cashSession.findFirst
        .mockResolvedValueOnce(open)
        .mockResolvedValueOnce(null);
      await expect(
        service.addMovement(commerceId, {
          type: 'INCOME',
          amount: 10,
          reason: 'Cambio',
        })
      ).rejects.toThrow('No hay una sesión de caja abierta');
      expect(mockPrismaService.cashMovement.create).not.toHaveBeenCalled();
    });

    it('el resumen informa lo vendido por otros medios sin sumarlo al efectivo', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue(open);
      mockPrismaService.order.aggregate.mockResolvedValue({
        _sum: { total: 0 },
        _count: 0,
      });
      mockPrismaService.cashMovement.groupBy.mockResolvedValue([]);
      mockPrismaService.order.groupBy.mockResolvedValueOnce([
        { paymentMethod: 'CARD', _sum: { total: 55 }, _count: 2 },
      ]);
      const r = await service.getCurrent(commerceId);
      expect(r?.otherSales).toEqual([{ method: 'CARD', total: 55, count: 2 }]);
      expect(r?.expectedAmount).toBe(100);
    });
  });

  describe('getCurrent', () => {
    it('returns null when there is no open session', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue(null);

      const result = await service.getCurrent(commerceId);

      expect(result).toBeNull();
    });

    it('returns the session enriched with the live summary', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue({
        id: 'session-1',
        commerceId,
        openingAmount: 100,
        openedAt: new Date('2026-07-03T10:00:00Z'),
        movements: [],
      });
      mockPrismaService.order.aggregate.mockResolvedValue({
        _sum: { total: 25 },
        _count: 1,
      });
      mockPrismaService.cashMovement.groupBy.mockResolvedValue([]);

      const result = await service.getCurrent(commerceId);

      expect(result?.expectedAmount).toBe(125);
      expect(result?.cashSalesTotal).toBe(25);
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when the session does not belong to the commerce', async () => {
      mockPrismaService.cashSession.findFirst.mockResolvedValue(null);

      await expect(
        service.findOne('other-session', commerceId)
      ).rejects.toThrow(NotFoundException);
      expect(mockPrismaService.cashSession.findFirst).toHaveBeenCalledWith({
        where: { id: 'other-session', commerceId },
        include: { movements: { orderBy: { createdAt: 'desc' } } },
      });
    });
  });
});
