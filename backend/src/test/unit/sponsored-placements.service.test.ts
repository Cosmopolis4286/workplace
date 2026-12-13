import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { SponsoredPlacementsService } from '../../domains/commerce-core/catalog/sponsored-placements.service';
import { InsufficientUsageCreditsError } from '../../domains/money/usage-credits/usage-credits.facade';

describe('SponsoredPlacementsService', () => {
  let prisma: any;
  let resolver: any;
  let grants: any;
  let credits: any;
  let service: SponsoredPlacementsService;

  const product = { id: 'p1', status: 'AVAILABLE', forSale: true };

  beforeEach(() => {
    prisma = {
      commerce: {
        findUnique: jest.fn().mockResolvedValue({ userId: 'owner' }),
      },
      product: { findFirst: jest.fn().mockResolvedValue(product) },
      sponsoredPlacement: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest
          .fn()
          .mockImplementation(({ data }) =>
            Promise.resolve({ id: 's1', ...data })
          ),
      },
      $transaction: jest.fn().mockImplementation((fn: any) => fn(prisma)),
    };
    resolver = { resolve: jest.fn().mockResolvedValue('c1') };
    grants = {
      hasFeature: jest.fn().mockResolvedValue(false),
      consumeUsage: jest.fn().mockResolvedValue(true),
    };
    credits = {
      isEnabled: jest.fn().mockReturnValue(true),
      getAvailable: jest.fn().mockResolvedValue(new Prisma.Decimal(10)),
      consume: jest.fn().mockResolvedValue({ applied: true }),
    };
    service = new SponsoredPlacementsService(prisma, resolver, grants, credits);
  });

  it('cobra en créditos (0.50 por día) y registra el puesto', async () => {
    const res = await service.purchase('owner', 'p1', 7);
    expect(credits.consume).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        userId: 'owner',
        concept: 'SPONSORED_SLOT',
        reference: 'SPONSOR-s1',
      })
    );
    expect(Number(credits.consume.mock.calls[0][1].units)).toBe(3.5);
    expect(res.data.source).toBe('CREDITS');
  });

  it('si el plan lo incluye no cobra créditos', async () => {
    grants.hasFeature.mockResolvedValue(true);
    const res = await service.purchase('owner', 'p1', 3);
    expect(credits.consume).not.toHaveBeenCalled();
    expect(res.data.source).toBe('PLAN');
    expect(grants.consumeUsage).toHaveBeenCalledWith('owner', 'search_sponsor');
  });

  it('si el plan ya no tiene usos, cae al cobro en créditos', async () => {
    grants.hasFeature.mockResolvedValue(true);
    grants.consumeUsage.mockResolvedValue(false);
    const res = await service.purchase('owner', 'p1', 3);
    expect(credits.consume).toHaveBeenCalled();
    expect(res.data.source).toBe('CREDITS');
  });

  it('créditos insuficientes → error claro y nada queda comprado', async () => {
    credits.consume.mockRejectedValue(
      new InsufficientUsageCreditsError(
        new Prisma.Decimal(0),
        new Prisma.Decimal(1.5)
      )
    );
    await expect(service.purchase('owner', 'p1', 3)).rejects.toThrow(
      BadRequestException
    );
  });

  it('solo el dueño del comercio puede patrocinar (no un empleado)', async () => {
    await expect(service.purchase('empleado', 'p1', 3)).rejects.toThrow(
      ForbiddenException
    );
    expect(credits.consume).not.toHaveBeenCalled();
  });

  it('rechaza duraciones fuera de las opciones', async () => {
    await expect(service.purchase('owner', 'p1', 5)).rejects.toThrow(
      BadRequestException
    );
  });

  it('rechaza producto ajeno, no disponible o ya patrocinado', async () => {
    prisma.product.findFirst.mockResolvedValueOnce(null);
    await expect(service.purchase('owner', 'p1', 3)).rejects.toThrow(
      NotFoundException
    );

    prisma.product.findFirst.mockResolvedValueOnce({
      ...product,
      status: 'OUT_OF_STOCK',
    });
    await expect(service.purchase('owner', 'p1', 3)).rejects.toThrow(
      BadRequestException
    );

    prisma.sponsoredPlacement.findMany.mockResolvedValueOnce([
      { productId: 'p1' },
    ]);
    await expect(service.purchase('owner', 'p1', 3)).rejects.toThrow(
      ConflictException
    );
  });

  it('respeta el tope de puestos activos por comercio', async () => {
    prisma.sponsoredPlacement.findMany.mockResolvedValueOnce([
      { productId: 'a' },
      { productId: 'b' },
      { productId: 'c' },
    ]);
    await expect(service.purchase('owner', 'p1', 3)).rejects.toThrow(
      ConflictException
    );
  });

  it('quote: precios, saldo y si el plan lo incluye', async () => {
    grants.hasFeature.mockResolvedValue(true);
    const res = await service.quote('owner');
    expect(res.data.includedInPlan).toBe(true);
    expect(res.data.options.every((o) => o.credits === 0)).toBe(true);
    expect(res.data.canPurchase).toBe(true);

    grants.hasFeature.mockResolvedValue(false);
    const paid = await service.quote('empleado');
    expect(paid.data.options.map((o) => o.credits)).toEqual([1.5, 3.5, 7]);
    expect(paid.data.canPurchase).toBe(false);
  });
});
