import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ReceiptsService,
  formatBs,
} from '../../domains/operations/receipts/receipts.service';

describe('ReceiptsService.create', () => {
  const prisma = {
    order: { findFirst: jest.fn() },
    commerce: { findUnique: jest.fn() },
    receipt: { count: jest.fn(), create: jest.fn() },
  };
  const i18n = { t: jest.fn((key: string) => key) };
  const exchangeRates = { resolveRateToUsd: jest.fn() };
  const service = new ReceiptsService(
    prisma as any,
    i18n as any,
    exchangeRates as any
  );
  const p2002 = (target: string[]) =>
    new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target },
    });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.order.findFirst.mockResolvedValue({ id: 'o1', receipt: null });
    prisma.commerce.findUnique.mockResolvedValue({ name: 'Comercio' });
    prisma.receipt.count.mockResolvedValue(0);
  });

  it('numera por comercio y reintenta si el número ya está tomado', async () => {
    prisma.receipt.create
      .mockRejectedValueOnce(p2002(['commerceId', 'receiptNumber']))
      .mockResolvedValueOnce({ id: 'r1' });

    await service.create('c1', 'o1');

    const numbers = prisma.receipt.create.mock.calls.map(
      (c: any[]) => c[0].data.receiptNumber
    );
    expect(numbers).toEqual([
      expect.stringMatching(/-00001$/),
      expect.stringMatching(/-00002$/),
    ]);
  });

  it('si el choque es por orderId, el comprobante ya fue emitido (409)', async () => {
    prisma.receipt.create.mockRejectedValueOnce(p2002(['orderId']));

    await expect(service.create('c1', 'o1')).rejects.toThrow(ConflictException);
    expect(prisma.receipt.create).toHaveBeenCalledTimes(1);
  });
});

describe('Total en bolívares del comprobante', () => {
  it('formatBs convierte USD a Bs con formato es-VE', () => {
    expect(formatBs('10', 36.5)).toMatch(/^Bs 365,00$/);
    expect(formatBs('1234.5', 2)).toBe('Bs 2.469,00');
  });

  const exchangeRates = { resolveRateToUsd: jest.fn() };
  const svc: any = new ReceiptsService(
    {} as any,
    { t: jest.fn() } as any,
    exchangeRates as any
  );

  beforeEach(() => jest.clearAllMocks());

  it('solo convierte si el comercio vende en USD', async () => {
    expect(await svc.resolveBsRate('VES')).toBeNull();
    expect(exchangeRates.resolveRateToUsd).not.toHaveBeenCalled();
  });

  it('devuelve la tasa VES vigente para comercios en USD', async () => {
    exchangeRates.resolveRateToUsd.mockResolvedValue({
      rateToUsd: new Prisma.Decimal('40.25'),
      source: 'bcv',
    });
    expect(await svc.resolveBsRate('USD')).toBe(40.25);
    expect(exchangeRates.resolveRateToUsd).toHaveBeenCalledWith('VES');
  });

  it('sin tasa vigente el comprobante sale solo en USD', async () => {
    exchangeRates.resolveRateToUsd.mockResolvedValue(null);
    expect(await svc.resolveBsRate('USD')).toBeNull();
  });
});
