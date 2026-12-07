import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import { AccountPayablesService } from '../../domains/money/accounts/account-payables.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ExchangeRatesService } from '../../domains/money/exchange-rates/exchange-rates.service';
import { AccountStatus } from '@prisma/client';
import { money } from '../money-matcher';

describe('AccountPayablesService', () => {
  let service: AccountPayablesService;

  const mockPrismaService = {
    supplier: { findFirst: jest.fn() },
    purchase: { findFirst: jest.fn() },
    accountPayable: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  };

  const mockExchangeRatesService = {
    resolveRateToUsd: jest.fn(),
  };

  const mockI18nService = {
    t: jest.fn((key: string) => key),
  };

  const commerceId = 'commerce-1';
  const userId = 'user-1';

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AccountPayablesService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: ExchangeRatesService, useValue: mockExchangeRatesService },
        { provide: I18nService, useValue: mockI18nService },
      ],
    }).compile();

    service = module.get<AccountPayablesService>(AccountPayablesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    const dto = {
      description: 'Compra a crédito',
      amount: 200,
      currencyCode: 'usd',
    };

    it('throws NotFoundException when supplier does not belong to commerce', async () => {
      mockPrismaService.supplier.findFirst.mockResolvedValue(null);

      await expect(
        service.create(commerceId, userId, {
          ...dto,
          supplierId: 'sup-1',
        } as any)
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when purchase does not belong to commerce', async () => {
      mockPrismaService.purchase.findFirst.mockResolvedValue(null);

      await expect(
        service.create(commerceId, userId, {
          ...dto,
          purchaseId: 'purchase-1',
        } as any)
      ).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException when the exchange rate is invalid', async () => {
      mockExchangeRatesService.resolveRateToUsd.mockResolvedValue(null);

      await expect(
        service.create(commerceId, userId, {
          ...dto,
          currencyCode: 'ves',
        } as any)
      ).rejects.toThrow(BadRequestException);
      expect(mockPrismaService.accountPayable.create).not.toHaveBeenCalled();
    });

    it('stores an immutable exchange rate snapshot converted to USD', async () => {
      mockExchangeRatesService.resolveRateToUsd.mockResolvedValue({
        rateToUsd: 40,
      });
      mockPrismaService.accountPayable.create.mockResolvedValue({
        id: 'pay-1',
      });

      await service.create(commerceId, userId, {
        ...dto,
        currencyCode: 'ves',
        amount: 8000,
      } as any);

      expect(mockPrismaService.accountPayable.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            currencyCode: 'VES',
            exchangeRateValue: 40,
            amountUsd: money(200),
            createdBy: userId,
          }),
        })
      );
    });
  });

  describe('markAsPaid', () => {
    it('throws NotFoundException when the payable does not belong to the commerce', async () => {
      mockPrismaService.accountPayable.findFirst.mockResolvedValue(null);

      await expect(service.markAsPaid('pay-1', commerceId)).rejects.toThrow(
        NotFoundException
      );
    });

    it('marks it as PAID with a paidAt timestamp', async () => {
      mockPrismaService.accountPayable.findFirst.mockResolvedValue({
        id: 'pay-1',
        commerceId,
        status: AccountStatus.PENDING,
      });

      await service.markAsPaid('pay-1', commerceId);

      expect(mockPrismaService.accountPayable.update).toHaveBeenCalledWith({
        where: { id: 'pay-1' },
        data: { status: AccountStatus.PAID, paidAt: expect.any(Date) },
      });
    });
  });

  describe('pago y vencimiento', () => {
    it('no vuelve a pagar una deuda ya pagada ni paga una cancelada', async () => {
      for (const status of [AccountStatus.PAID, AccountStatus.CANCELLED]) {
        mockPrismaService.accountPayable.findFirst.mockResolvedValue({
          id: 'pay-1',
          commerceId,
          status,
        });
        await expect(service.markAsPaid('pay-1', commerceId)).rejects.toThrow(
          'accounts.payable_not_open'
        );
      }
      expect(mockPrismaService.accountPayable.update).not.toHaveBeenCalled();
    });

    it('findAll marca como vencida la cuenta abierta con fecha anterior a hoy', async () => {
      mockPrismaService.accountPayable.findMany.mockResolvedValue([
        {
          id: 'a',
          status: AccountStatus.PENDING,
          dueDate: new Date('2020-01-01T00:00:00Z'),
        },
        {
          id: 'b',
          status: AccountStatus.PAID,
          dueDate: new Date('2020-01-01T00:00:00Z'),
        },
        { id: 'c', status: AccountStatus.PENDING, dueDate: null },
      ]);
      const rows = await service.findAll(commerceId, {} as any);
      expect(rows[0].isOverdue).toBe(true);
      expect(rows[0].daysOverdue).toBeGreaterThan(1000);
      expect(rows[1].isOverdue).toBe(false);
      expect(rows[2].isOverdue).toBe(false);
    });

    it('el filtro OVERDUE consulta abiertas con fecha anterior a hoy', async () => {
      mockPrismaService.accountPayable.findMany.mockResolvedValue([]);
      await service.findAll(commerceId, { status: 'OVERDUE' } as any);
      const where =
        mockPrismaService.accountPayable.findMany.mock.calls[0][0].where;
      expect(where.status).toEqual({ in: ['PENDING', 'OVERDUE'] });
      expect(where.dueDate.lt).toBeInstanceOf(Date);
    });

    it('una compra no puede tener dos cuentas por pagar', async () => {
      mockPrismaService.purchase.findFirst.mockResolvedValue({ id: 'p1' });
      mockPrismaService.accountPayable.findFirst.mockResolvedValue({ id: 'x' });
      await expect(
        service.create(commerceId, userId, {
          description: 'd',
          amount: 10,
          currencyCode: 'USD',
          purchaseId: 'p1',
        } as any)
      ).rejects.toThrow('accounts.purchase_already_has_payable');
    });
  });

  describe('remove', () => {
    it('deletes only after confirming ownership', async () => {
      mockPrismaService.accountPayable.findFirst.mockResolvedValue({
        id: 'pay-1',
        commerceId,
      });

      await service.remove('pay-1', commerceId);

      expect(mockPrismaService.accountPayable.delete).toHaveBeenCalledWith({
        where: { id: 'pay-1' },
      });
    });
  });
});
