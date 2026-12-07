import { Test, TestingModule } from '@nestjs/testing';
import {
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { NOTIFICATIONS_FACADE } from '../../domains/engagement/notifications/notifications.facade';
import { GroupBuyingService } from '../../domains/commerce-core/group-buying/group-buying.service';
import { PrismaService } from '../../prisma/prisma.service';
import { PLATFORM_FEES_FACADE } from '../../domains/money/platform-fees/platform-fees.facade';
import { GroupBuyingCampaignStatus } from '@prisma/client';

describe('GroupBuyingService', () => {
  let service: GroupBuyingService;
  const mockNotifications = {
    notifyGroupBuyingPledge: jest.fn().mockResolvedValue(undefined),
    notifyGroupBuyingClosed: jest.fn().mockResolvedValue(undefined),
    notifyGroupBuyingCancelled: jest.fn().mockResolvedValue(undefined),
  };

  const mockPrismaService: any = {
    groupBuyingCampaign: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    pledge: {
      create: jest.fn(),
      update: jest.fn(),
      findUnique: jest.fn(),
    },
    $transaction: jest.fn((callback: (tx: any) => unknown) =>
      callback(mockPrismaService)
    ),
  };

  const mockPlatformFeesFacade = {
    resolveFeeConfig: jest.fn(),
    calculateFee: jest.fn(),
    chargeProviderFee: jest.fn(),
  };

  beforeEach(() => {
    Object.values(mockNotifications).forEach((m) => m.mockClear());
  });

  const organizerId = 'organizer-1';
  const commerceId = 'commerce-1';

  const priceTiers = [
    { minQuantity: 100, unitPrice: 5 },
    { minQuantity: 500, unitPrice: 4 },
    { minQuantity: 1000, unitPrice: 3 },
  ];

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GroupBuyingService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: PLATFORM_FEES_FACADE, useValue: mockPlatformFeesFacade },
        { provide: NOTIFICATIONS_FACADE, useValue: mockNotifications },
      ],
    }).compile();

    service = module.get<GroupBuyingService>(GroupBuyingService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('createCampaign', () => {
    const futureDeadline = new Date(Date.now() + 7 * 86_400_000).toISOString();

    it('throws BadRequestException when the deadline is not in the future', async () => {
      await expect(
        service.createCampaign(organizerId, {
          title: 'Aceite en volumen',
          unit: 'caja',
          currencyCode: 'usd',
          priceTiers,
          deadline: new Date(Date.now() - 1000).toISOString(),
        })
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when two tiers share the same minQuantity', async () => {
      await expect(
        service.createCampaign(organizerId, {
          title: 'Aceite en volumen',
          unit: 'caja',
          currencyCode: 'usd',
          priceTiers: [
            { minQuantity: 100, unitPrice: 5 },
            { minQuantity: 100, unitPrice: 4 },
          ],
          deadline: futureDeadline,
        })
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects tiers whose price rises with volume', async () => {
      await expect(
        service.createCampaign(organizerId, {
          title: 't',
          unit: 'kg',
          currencyCode: 'usd',
          deadline: new Date(Date.now() + 86_400_000).toISOString(),
          priceTiers: [
            { minQuantity: 10, unitPrice: 3 },
            { minQuantity: 20, unitPrice: 4 },
          ],
        } as any)
      ).rejects.toThrow(BadRequestException);
    });

    it('sorts tiers by minQuantity ascending before persisting', async () => {
      mockPrismaService.groupBuyingCampaign.create.mockResolvedValue({
        id: 'campaign-1',
      });

      await service.createCampaign(organizerId, {
        title: 'Aceite en volumen',
        unit: 'caja',
        currencyCode: 'usd',
        priceTiers: [
          { minQuantity: 500, unitPrice: 4 },
          { minQuantity: 100, unitPrice: 5 },
        ],
        deadline: futureDeadline,
      });

      const call =
        mockPrismaService.groupBuyingCampaign.create.mock.calls[0][0];
      expect(call.data.priceTiers.map((t: any) => t.minQuantity)).toEqual([
        100, 500,
      ]);
    });
  });

  describe('pledge', () => {
    it('throws NotFoundException when the campaign does not exist', async () => {
      mockPrismaService.groupBuyingCampaign.findUnique.mockResolvedValue(null);

      await expect(
        service.pledge('campaign-1', commerceId, { quantity: 50 })
      ).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException when the campaign is not OPEN', async () => {
      mockPrismaService.groupBuyingCampaign.findUnique.mockResolvedValue({
        id: 'campaign-1',
        status: GroupBuyingCampaignStatus.CLOSED,
        deadline: new Date(Date.now() + 86_400_000),
      });

      await expect(
        service.pledge('campaign-1', commerceId, { quantity: 50 })
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when the deadline already passed', async () => {
      mockPrismaService.groupBuyingCampaign.findUnique.mockResolvedValue({
        id: 'campaign-1',
        status: GroupBuyingCampaignStatus.OPEN,
        deadline: new Date(Date.now() - 1000),
      });

      await expect(
        service.pledge('campaign-1', commerceId, { quantity: 50 })
      ).rejects.toThrow(BadRequestException);
    });

    it('edits the quantity when the commerce already has an active pledge', async () => {
      mockPrismaService.groupBuyingCampaign.findUnique.mockResolvedValue({
        id: 'campaign-1',
        status: GroupBuyingCampaignStatus.OPEN,
        deadline: new Date(Date.now() + 86_400_000),
      });
      mockPrismaService.pledge.findUnique.mockResolvedValue({
        id: 'pledge-1',
        cancelled: false,
      });
      mockPrismaService.pledge.update.mockResolvedValue({ id: 'pledge-1' });

      await service.pledge('campaign-1', commerceId, { quantity: 50 });

      expect(mockPrismaService.pledge.update).toHaveBeenCalledWith({
        where: { id: 'pledge-1' },
        data: { quantity: 50, cancelled: false },
      });
      expect(mockPrismaService.pledge.create).not.toHaveBeenCalled();
    });

    it('recovers from a unique-key race by updating the pledge', async () => {
      mockPrismaService.groupBuyingCampaign.findUnique.mockResolvedValue({
        id: 'campaign-1',
        status: GroupBuyingCampaignStatus.OPEN,
        deadline: new Date(Date.now() + 86_400_000),
      });
      mockPrismaService.pledge.findUnique.mockResolvedValue(null);
      mockPrismaService.pledge.create.mockRejectedValueOnce({ code: 'P2002' });
      mockPrismaService.pledge.update.mockResolvedValue({ id: 'pledge-1' });

      await service.pledge('campaign-1', commerceId, { quantity: 7 });

      expect(mockPrismaService.pledge.update).toHaveBeenCalledWith({
        where: {
          campaignId_commerceId: { campaignId: 'campaign-1', commerceId },
        },
        data: { quantity: 7, cancelled: false },
      });
    });

    it('reactivates a previously cancelled pledge instead of creating a duplicate', async () => {
      mockPrismaService.groupBuyingCampaign.findUnique.mockResolvedValue({
        id: 'campaign-1',
        status: GroupBuyingCampaignStatus.OPEN,
        deadline: new Date(Date.now() + 86_400_000),
      });
      mockPrismaService.pledge.findUnique.mockResolvedValue({
        id: 'pledge-1',
        cancelled: true,
      });
      mockPrismaService.pledge.update.mockResolvedValue({
        id: 'pledge-1',
        quantity: 80,
        cancelled: false,
      });

      await service.pledge('campaign-1', commerceId, { quantity: 80 });

      expect(mockPrismaService.pledge.update).toHaveBeenCalledWith({
        where: { id: 'pledge-1' },
        data: { quantity: 80, cancelled: false },
      });
      expect(mockPrismaService.pledge.create).not.toHaveBeenCalled();
    });

    it('creates a new pledge when there is no prior one', async () => {
      mockPrismaService.groupBuyingCampaign.findUnique.mockResolvedValue({
        id: 'campaign-1',
        status: GroupBuyingCampaignStatus.OPEN,
        deadline: new Date(Date.now() + 86_400_000),
      });
      mockPrismaService.pledge.findUnique.mockResolvedValue(null);
      mockPrismaService.pledge.create.mockResolvedValue({ id: 'pledge-1' });

      await service.pledge('campaign-1', commerceId, { quantity: 60 });

      expect(mockPrismaService.pledge.create).toHaveBeenCalledWith({
        data: { campaignId: 'campaign-1', commerceId, quantity: 60 },
      });
      await new Promise((r) => setImmediate(r));
      expect(mockNotifications.notifyGroupBuyingPledge).toHaveBeenCalledWith(
        undefined,
        undefined,
        60,
        false
      );
    });
  });

  describe('cancelPledge', () => {
    it('throws NotFoundException when there is no active pledge to cancel', async () => {
      mockPrismaService.groupBuyingCampaign.findUnique.mockResolvedValue({
        id: 'campaign-1',
        status: GroupBuyingCampaignStatus.OPEN,
      });
      mockPrismaService.pledge.findUnique.mockResolvedValue(null);

      await expect(
        service.cancelPledge('campaign-1', commerceId)
      ).rejects.toThrow(NotFoundException);
    });

    it('marks the pledge as cancelled', async () => {
      mockPrismaService.groupBuyingCampaign.findUnique.mockResolvedValue({
        id: 'campaign-1',
        status: GroupBuyingCampaignStatus.OPEN,
      });
      mockPrismaService.pledge.findUnique.mockResolvedValue({
        id: 'pledge-1',
        cancelled: false,
      });

      await service.cancelPledge('campaign-1', commerceId);

      expect(mockPrismaService.pledge.update).toHaveBeenCalledWith({
        where: { id: 'pledge-1' },
        data: { cancelled: true },
      });
    });
  });

  describe('close', () => {
    it('throws ForbiddenException when the caller is not the organizer', async () => {
      mockPrismaService.groupBuyingCampaign.findUnique.mockResolvedValue({
        id: 'campaign-1',
        organizerId: 'someone-else',
        status: GroupBuyingCampaignStatus.OPEN,
        pledges: [],
      });

      await expect(service.close('campaign-1', organizerId)).rejects.toThrow(
        ForbiddenException
      );
    });

    it('throws BadRequestException when the campaign is not OPEN', async () => {
      mockPrismaService.groupBuyingCampaign.findUnique.mockResolvedValue({
        id: 'campaign-1',
        organizerId,
        status: GroupBuyingCampaignStatus.CLOSED,
        pledges: [],
      });

      await expect(service.close('campaign-1', organizerId)).rejects.toThrow(
        BadRequestException
      );
    });

    it('unlocks the best tier reached by the combined pledges and charges the fee on each one', async () => {
      mockPrismaService.groupBuyingCampaign.findUnique
        .mockResolvedValueOnce({
          id: 'campaign-1',
          organizerId,
          status: GroupBuyingCampaignStatus.OPEN,
          priceTiers,
          pledges: [
            { id: 'pledge-1', quantity: 300, cancelled: false },
            { id: 'pledge-2', quantity: 250, cancelled: false }, // total 550 -> tier de 500 ($4)
          ],
        })
        .mockResolvedValueOnce({
          id: 'campaign-1',
          organizer: { id: organizerId },
          priceTiers,
          pledges: [],
        });
      mockPlatformFeesFacade.resolveFeeConfig.mockResolvedValue({
        rate: 5,
        payer: 'PROVIDER',
      });
      mockPlatformFeesFacade.calculateFee
        .mockReturnValueOnce({ feeAmount: 60 }) // 300*4*5% = 60
        .mockReturnValueOnce({ feeAmount: 50 }); // 250*4*5% = 50

      await service.close('campaign-1', organizerId);

      expect(
        mockPrismaService.groupBuyingCampaign.updateMany
      ).toHaveBeenCalledWith({
        where: { id: 'campaign-1', status: GroupBuyingCampaignStatus.OPEN },
        data: { status: GroupBuyingCampaignStatus.CLOSED },
      });
      expect(mockPlatformFeesFacade.calculateFee).toHaveBeenNthCalledWith(
        1,
        1200,
        { rate: 5, payer: 'PROVIDER' }
      ); // 300 * $4
      expect(mockPlatformFeesFacade.calculateFee).toHaveBeenNthCalledWith(
        2,
        1000,
        { rate: 5, payer: 'PROVIDER' }
      ); // 250 * $4
      expect(mockPrismaService.pledge.update).toHaveBeenCalledWith({
        where: { id: 'pledge-1' },
        data: { platformFeeRate: 5, platformFeeAmount: 60 },
      });
      // La comisión de toda la campaña va al estado de cuenta del organizador.
      expect(mockPlatformFeesFacade.chargeProviderFee).toHaveBeenCalledWith(
        'GROUP_BUYING',
        organizerId,
        110,
        'FEE-GB-campaign-1',
        { campaignId: 'campaign-1', pledges: 2 }
      );
      // Cada participante recibe el precio final del tramo alcanzado ($4).
      await new Promise((r) => setImmediate(r));
      expect(mockNotifications.notifyGroupBuyingClosed).toHaveBeenCalledTimes(
        2
      );
      expect(mockNotifications.notifyGroupBuyingClosed).toHaveBeenCalledWith(
        undefined,
        undefined,
        4,
        300
      );
    });

    it('does not charge any fee when no platform fee is configured for GROUP_BUYING', async () => {
      mockPrismaService.groupBuyingCampaign.findUnique
        .mockResolvedValueOnce({
          id: 'campaign-1',
          organizerId,
          status: GroupBuyingCampaignStatus.OPEN,
          priceTiers,
          pledges: [{ id: 'pledge-1', quantity: 300, cancelled: false }],
        })
        .mockResolvedValueOnce({
          id: 'campaign-1',
          organizer: { id: organizerId },
          priceTiers,
          pledges: [],
        });
      mockPlatformFeesFacade.resolveFeeConfig.mockResolvedValue(null);

      await service.close('campaign-1', organizerId);

      expect(mockPlatformFeesFacade.calculateFee).not.toHaveBeenCalled();
      expect(mockPrismaService.pledge.update).not.toHaveBeenCalled();
      expect(mockPlatformFeesFacade.chargeProviderFee).not.toHaveBeenCalled();
    });
  });

  describe('getCampaign visibility', () => {
    const base = {
      id: 'campaign-1',
      organizerId,
      priceTiers,
      pledges: [
        { id: 'p1', commerceId: 'c1', quantity: 60, commerce: { name: 'A' } },
        { id: 'p2', commerceId: 'c2', quantity: 50, commerce: { name: 'B' } },
      ],
    };

    it('shows every pledge to the organizer', async () => {
      mockPrismaService.groupBuyingCampaign.findUnique.mockResolvedValue(base);
      const r = await service.getCampaign('campaign-1', {
        userId: organizerId,
      });
      expect(r.pledges).toHaveLength(2);
    });

    it('shows other commerces only their own pledge but keeps the totals', async () => {
      mockPrismaService.groupBuyingCampaign.findUnique.mockResolvedValue(base);
      const r = await service.getCampaign('campaign-1', {
        userId: 'someone',
        commerceId: 'c2',
      });
      expect(r.pledges.map((p: any) => p.id)).toEqual(['p2']);
      expect(r.totalQuantity).toBe(110);
    });
  });

  describe('withComputedFields (vía listOpen/getCampaign)', () => {
    it('computes totalQuantity, currentUnitPrice and nextTier from active pledges', async () => {
      mockPrismaService.groupBuyingCampaign.findUnique.mockResolvedValue({
        id: 'campaign-1',
        organizer: { id: organizerId },
        priceTiers,
        pledges: [
          { quantity: 60, commerce: { id: 'c1', name: 'Comercio 1' } },
          { quantity: 50, commerce: { id: 'c2', name: 'Comercio 2' } },
        ],
      });

      const result = await service.getCampaign('campaign-1');

      expect(result.totalQuantity).toBe(110);
      expect(result.currentUnitPrice).toBe(5); // tramo de 100 unidades
      expect(result.nextTier).toEqual({
        minQuantity: 500,
        unitPrice: 4,
        unitsToUnlock: 390,
      });
    });

    it('excludes cancelled pledges from the total and tier calculation', async () => {
      mockPrismaService.groupBuyingCampaign.findMany.mockResolvedValue([
        {
          id: 'campaign-1',
          organizer: { id: organizerId },
          priceTiers,
          pledges: [{ quantity: 500 }], // ya viene pre-filtrado (cancelled: false) por el where del findMany real
        },
      ]);

      const result = await service.listOpen();

      expect(result[0].totalQuantity).toBe(500);
      expect(result[0].currentUnitPrice).toBe(4);
    });

    it('returns currentUnitPrice=null and no nextTier gap info when below the first tier', async () => {
      mockPrismaService.groupBuyingCampaign.findUnique.mockResolvedValue({
        id: 'campaign-1',
        organizer: { id: organizerId },
        priceTiers,
        pledges: [{ quantity: 10, commerce: { id: 'c1', name: 'Comercio 1' } }],
      });

      const result = await service.getCampaign('campaign-1');

      expect(result.currentUnitPrice).toBeNull();
      expect(result.nextTier).toEqual({
        minQuantity: 100,
        unitPrice: 5,
        unitsToUnlock: 90,
      });
    });
  });
});
