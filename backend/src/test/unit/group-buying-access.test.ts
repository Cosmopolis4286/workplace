import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { GroupBuyingAccessService } from '../../domains/commerce-core/group-buying/group-buying-access.service';

describe('GroupBuyingAccessService', () => {
  const prisma: any = {
    groupBuyingAccess: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    commerce: { findUnique: jest.fn() },
    pledge: { updateMany: jest.fn() },
    $transaction: jest.fn((cb: (tx: any) => unknown) => cb(prisma)),
  };
  const settings = { isGroupBuyingEnabled: jest.fn() };
  const notifications = {
    notifyAdminsPendingReview: jest.fn().mockResolvedValue(undefined),
    notifyGroupBuyingAccessDecision: jest.fn().mockResolvedValue(undefined),
  };
  const audit = { log: jest.fn().mockResolvedValue(undefined) };
  let service: GroupBuyingAccessService;

  beforeEach(() => {
    jest.clearAllMocks();
    settings.isGroupBuyingEnabled.mockResolvedValue(true);
    prisma.groupBuyingAccess.findUnique.mockResolvedValue(null);
    service = new GroupBuyingAccessService(
      prisma,
      settings as any,
      notifications as any,
      audit
    );
  });

  describe('assertAccess', () => {
    it('bloquea todo si el módulo está apagado, aunque el comercio tenga nivel', async () => {
      settings.isGroupBuyingEnabled.mockResolvedValue(false);
      prisma.groupBuyingAccess.findUnique.mockResolvedValue({
        level: 'ORGANIZER',
      });
      await expect(service.assertAccess('c1', 'PARTICIPANT')).rejects.toThrow(
        ForbiddenException
      );
    });

    it('sin fila = sin acceso', async () => {
      await expect(service.assertAccess('c1', 'PARTICIPANT')).rejects.toThrow(
        /no está habilitado para participar/
      );
    });

    it('PARTICIPANT participa pero no organiza', async () => {
      prisma.groupBuyingAccess.findUnique.mockResolvedValue({
        level: 'PARTICIPANT',
      });
      await expect(
        service.assertAccess('c1', 'PARTICIPANT')
      ).resolves.toBeDefined();
      await expect(service.assertAccess('c1', 'ORGANIZER')).rejects.toThrow(
        /organizar/
      );
    });

    it('ORGANIZER puede ambas cosas', async () => {
      prisma.groupBuyingAccess.findUnique.mockResolvedValue({
        level: 'ORGANIZER',
      });
      await expect(service.assertAccess('c1', 'ORGANIZER')).resolves.toBe(
        'ORGANIZER'
      );
      await expect(
        service.assertAccess('c1', 'PARTICIPANT')
      ).resolves.toBeDefined();
    });
  });

  describe('requestAccess', () => {
    it('registra la solicitud pendiente y avisa a la administración', async () => {
      await service.requestAccess('c1', 'ORGANIZER', 'Somos mayoristas');
      expect(prisma.groupBuyingAccess.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            level: 'NONE',
            requestedLevel: 'ORGANIZER',
            requestNote: 'Somos mayoristas',
          }),
        })
      );
      expect(notifications.notifyAdminsPendingReview).toHaveBeenCalled();
    });

    it('no deja pedir un nivel que ya tiene ni NONE', async () => {
      prisma.groupBuyingAccess.findUnique.mockResolvedValue({
        level: 'ORGANIZER',
      });
      await expect(service.requestAccess('c1', 'PARTICIPANT')).rejects.toThrow(
        BadRequestException
      );
      await expect(service.requestAccess('c1', 'NONE')).rejects.toThrow(
        BadRequestException
      );
    });

    it('con el módulo apagado no se aceptan solicitudes', async () => {
      settings.isGroupBuyingEnabled.mockResolvedValue(false);
      await expect(service.requestAccess('c1', 'PARTICIPANT')).rejects.toThrow(
        ForbiddenException
      );
    });
  });

  describe('setAccess', () => {
    beforeEach(() => {
      prisma.commerce.findUnique.mockResolvedValue({
        id: 'c1',
        name: 'Mayorista',
      });
    });

    it('aprueba, limpia la solicitud, audita y notifica', async () => {
      await service.setAccess(
        'c1',
        'PARTICIPANT',
        'admin-1',
        'Comercio verificado'
      );
      expect(prisma.groupBuyingAccess.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({
            level: 'PARTICIPANT',
            requestedLevel: null,
            decidedById: 'admin-1',
            decisionReason: 'Comercio verificado',
          }),
        })
      );
      expect(prisma.pledge.updateMany).not.toHaveBeenCalled();
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ module: 'group-buying', userId: 'admin-1' })
      );
      expect(
        notifications.notifyGroupBuyingAccessDecision
      ).toHaveBeenCalledWith('c1', true, 'PARTICIPANT', 'Comercio verificado');
    });

    it('revocar (NONE) cancela sus compromisos en campañas abiertas', async () => {
      await service.setAccess('c1', 'NONE', 'admin-1', 'Incumplió una entrega');
      expect(prisma.pledge.updateMany).toHaveBeenCalledWith({
        where: {
          commerceId: 'c1',
          cancelled: false,
          campaign: { status: 'OPEN' },
        },
        data: { cancelled: true },
      });
      expect(
        notifications.notifyGroupBuyingAccessDecision
      ).toHaveBeenCalledWith('c1', false, 'NONE', 'Incumplió una entrega');
    });
  });
});
