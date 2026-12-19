import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  FOUNDER_LIMIT,
  PlatformFeesService,
} from '../../domains/money/platform-fees/platform-fees.service';

describe('Plan fundador', () => {
  const prisma: any = {
    platformFeeRate: { findFirst: jest.fn() },
    platformFeeOverride: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn((args: any) => args),
    },
    subscription: { findFirst: jest.fn() },
    user: { findUnique: jest.fn() },
    $transaction: jest.fn((ops: any[]) => Promise.all(ops)),
  };
  const service = new PlatformFeesService(prisma, {} as any);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.user.findUnique.mockResolvedValue({ id: 'u1' });
    prisma.platformFeeOverride.findFirst.mockResolvedValue(null);
    prisma.platformFeeOverride.findMany.mockResolvedValue([]);
  });

  it('otorga 0 % en los 5 tipos por 90 días', async () => {
    const res = await service.grantFounder('u1');
    expect(prisma.platformFeeOverride.create).toHaveBeenCalledTimes(5);
    const data = prisma.platformFeeOverride.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ rate: 0, userId: 'u1', isFounder: true });
    const days = (res.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(89.9);
    expect(days).toBeLessThanOrEqual(90);
  });

  it('rechaza usuario inexistente, repetido o con cupo lleno', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(null);
    await expect(service.grantFounder('x')).rejects.toBeInstanceOf(
      NotFoundException
    );

    prisma.platformFeeOverride.findFirst.mockResolvedValueOnce({ id: 'o' });
    await expect(service.grantFounder('u1')).rejects.toBeInstanceOf(
      ConflictException
    );

    prisma.platformFeeOverride.findMany.mockResolvedValueOnce(
      Array.from({ length: FOUNDER_LIMIT }, (_, i) => ({ userId: `f${i}` }))
    );
    await expect(service.grantFounder('u1')).rejects.toBeInstanceOf(
      ConflictException
    );
    expect(prisma.platformFeeOverride.create).not.toHaveBeenCalled();
  });

  it('resolveFeeConfig ignora overrides vencidos (filtra por expiresAt)', async () => {
    prisma.platformFeeRate.findFirst.mockResolvedValue({
      rate: 5,
      payer: 'PROVIDER',
    });
    await service.resolveFeeConfig('ORDER', 'u1');
    const where = prisma.platformFeeOverride.findFirst.mock.calls[0][0].where;
    expect(where.OR).toEqual([
      { expiresAt: null },
      { expiresAt: { gt: expect.any(Date) } },
    ]);
  });

  it('getFounderStatus: fundador vigente y no fundador', async () => {
    const until = new Date(Date.now() + 86_400_000);
    prisma.platformFeeOverride.findFirst.mockResolvedValueOnce({
      expiresAt: until,
      rate: 0,
    });
    expect(await service.getFounderStatus('u1')).toEqual({
      isFounder: true,
      expiresAt: until,
      rate: 0,
    });
    expect(await service.getFounderStatus('u2')).toEqual({ isFounder: false });
  });
});
