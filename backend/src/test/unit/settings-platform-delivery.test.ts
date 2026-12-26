import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { SettingsService } from '../../domains/platform/settings/settings.service';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { PLAN_LIMITS_FACADE } from '../../domains/money/plans/plan-limits.facade';
import { AccountTypeResolver } from '../../common/account-type/account-type.resolver';
import { CapabilitiesService } from '../../common/capabilities/capabilities.service';
import { CommerceSettingsStrategy } from '../../domains/platform/settings/strategies/commerce-settings.strategy';
import { FreelancerSettingsStrategy } from '../../domains/platform/settings/strategies/freelancer-settings.strategy';

describe('SettingsService.updateOperationSettings · repartidores de WorkPlace', () => {
  let service: SettingsService;
  const prisma = {
    commerceSettings: {
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        SettingsService,
        { provide: PrismaService, useValue: prisma },
        { provide: RedisService, useValue: { del: jest.fn() } },
        { provide: PLAN_LIMITS_FACADE, useValue: {} },
        { provide: AccountTypeResolver, useValue: {} },
        { provide: CapabilitiesService, useValue: {} },
        {
          provide: CommerceSettingsStrategy,
          useValue: {
            getCommerce: jest.fn().mockResolvedValue({ id: 'c1' }),
            getOrCreateSettings: jest.fn(),
          },
        },
        { provide: FreelancerSettingsStrategy, useValue: {} },
      ],
    }).compile();
    service = module.get(SettingsService);
  });

  it('no se activa sin zonas con tarifa: no hay a quién ni cuánto pagarle', async () => {
    prisma.commerceSettings.findUnique.mockResolvedValue({ deliveryZones: [] });
    await expect(
      service.updateOperationSettings('u1', { platformDelivery: true })
    ).rejects.toThrow(BadRequestException);
    expect(prisma.commerceSettings.update).not.toHaveBeenCalled();
  });

  it('se activa si ya hay zonas guardadas o llegan en el mismo cambio', async () => {
    prisma.commerceSettings.findUnique.mockResolvedValue({
      deliveryZones: [{ name: 'El Triunfo', fee: 2 }],
    });
    await service.updateOperationSettings('u1', { platformDelivery: true });
    expect(prisma.commerceSettings.update).toHaveBeenCalledTimes(1);

    await service.updateOperationSettings('u1', {
      platformDelivery: true,
      deliveryZones: [{ name: 'Sierra', fee: 3 }],
    });
    expect(prisma.commerceSettings.update).toHaveBeenCalledTimes(2);
  });

  it('apagarlo no exige zonas', async () => {
    await service.updateOperationSettings('u1', { platformDelivery: false });
    expect(prisma.commerceSettings.update).toHaveBeenCalledTimes(1);
  });
});
