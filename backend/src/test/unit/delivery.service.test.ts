import { promises as fsPromises } from 'fs';
import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import { DeliveryService } from '../../domains/operations/delivery/delivery.service';
import { PrismaService } from '../../prisma/prisma.service';
import { CommerceResolverService } from '../../common/commerce-resolver/commerce-resolver.service';
import { NotificationsService } from '../../domains/engagement/notifications/notifications.service';
import { TelegramService } from '../../domains/engagement/telegram/telegram.service';
import { MailService } from '../../domains/engagement/mail/mail.service';
import { REPUTATION_FACADE } from '../../domains/reputation/reputation.facade';
import { TrackingService } from '../../domains/operations/delivery/tracking/tracking.service';
import { TrackingGateway } from '../../domains/operations/delivery/tracking/tracking.gateway';

jest.mock('../../domains/operations/delivery/delivery-proof.util', () => ({
  ...jest.requireActual(
    '../../domains/operations/delivery/delivery-proof.util'
  ),
  ensureProofDir: jest.fn(),
  deleteProofFile: jest.fn().mockResolvedValue(undefined),
}));

describe('DeliveryService — driver invitations & assignability', () => {
  let service: DeliveryService;
  let mockPrismaService: any;
  let mockNotificationsService: Partial<NotificationsService>;
  let mockMailService: Partial<MailService>;

  const I18N_MESSAGES: Record<string, string> = {
    'delivery.driver.not_found': 'Repartidor no encontrado',
    'delivery.driver.not_found_in_commerce':
      'Repartidor no encontrado en este comercio',
    'delivery.driver.not_active': 'El repartidor no está activo',
    'delivery.driver.kyc_required':
      'Este repartidor debe verificar su identidad antes de recibir entregas.',
    'delivery.driver.grace_expired':
      'Este repartidor no tiene una cuenta verificada vinculada. Invítalo a registrarse para volver a asignarle entregas.',
    'delivery.delivery.not_found': 'Entrega no encontrada',
    'delivery.invitation.not_found': 'Invitación no encontrada',
    'delivery.invitation.already_pending':
      'Ya existe una invitación pendiente para este correo',
    'delivery.invitation.no_longer_pending':
      'Esta invitación ya no está pendiente',
    'delivery.invitation.no_longer_available':
      'Esta invitación ya no está disponible',
    'delivery.invitation.expired':
      'Esta invitación expiró. Solicita una nueva.',
    'delivery.invitation.already_linked':
      'Tu cuenta ya está vinculada como repartidor',
    'delivery.invitation.user_not_found': 'Usuario no encontrado',
  };
  const mockI18nService = {
    t: jest.fn((key: string) => I18N_MESSAGES[key] ?? key),
  };

  function baseInvitation(overrides: Partial<any> = {}) {
    return {
      id: 'invite-1',
      token: 'token-1',
      commerceId: 'commerce-1',
      email: 'driver@example.com',
      phone: null,
      name: null,
      status: 'PENDING',
      driverId: null,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      acceptedAt: null,
      createdAt: new Date(),
      ...overrides,
    };
  }

  function baseDriver(overrides: Partial<any> = {}) {
    return {
      id: 'driver-1',
      name: 'Juan Pérez',
      phone: '+58123',
      commerceId: 'commerce-1',
      isActive: true,
      userId: null,
      graceUntil: null,
      user: null,
      ...overrides,
    };
  }

  beforeEach(async () => {
    jest.clearAllMocks();

    mockPrismaService = {
      commerce: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'commerce-1', name: 'Comercio Uno' }),
      },
      driver: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn(),
      },
      driverInvitation: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      delivery: {
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn(),
        delete: jest.fn().mockResolvedValue({}),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      catalogOrder: { findUnique: jest.fn() },
      user: {
        findUnique: jest.fn(),
      },
      $transaction: jest.fn(async (operation: any) =>
        typeof operation === 'function'
          ? operation(mockPrismaService)
          : Promise.all(operation)
      ),
    };

    mockNotificationsService = {
      notifyDriverInvitationAccepted: jest.fn().mockResolvedValue(undefined),
      notifyDeliveryStatusChange: jest.fn().mockResolvedValue(undefined),
      notifyCustomerDeliveryStatus: jest.fn().mockResolvedValue(undefined),
      notifyDriverAssigned: jest.fn().mockResolvedValue(undefined),
      notifyDeliveryAvailable: jest.fn().mockResolvedValue(undefined),
      notifyDriverUnassigned: jest.fn().mockResolvedValue(undefined),
      notifyDriverSettlement: jest.fn().mockResolvedValue(undefined),
    } as any;

    mockMailService = {
      sendDriverInvitation: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DeliveryService,
        { provide: PrismaService, useValue: mockPrismaService },
        {
          provide: CommerceResolverService,
          useValue: {
            resolve: jest.fn(async (userId: string) => {
              const commerce = await mockPrismaService.commerce.findUnique({
                where: { userId },
              });
              return commerce?.id ?? userId;
            }),
            resolveOrCreate: jest.fn(),
          },
        },
        { provide: NotificationsService, useValue: mockNotificationsService },
        { provide: TelegramService, useValue: {} },
        { provide: MailService, useValue: mockMailService },
        { provide: I18nService, useValue: mockI18nService },
        {
          provide: REPUTATION_FACADE,
          useValue: {
            recalculate: jest.fn().mockResolvedValue(undefined),
            getScore: jest.fn().mockResolvedValue(null),
          },
        },
        {
          provide: TrackingService,
          useValue: { syncTrackingActive: jest.fn().mockResolvedValue(false) },
        },
        {
          provide: TrackingGateway,
          useValue: {
            emitStatusUpdate: jest.fn(),
            emitLocationUpdate: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<DeliveryService>(DeliveryService);
  });

  describe('inviteDriver', () => {
    it('creates an invitation and sends the email', async () => {
      mockPrismaService.driverInvitation.findFirst.mockResolvedValue(null);
      mockPrismaService.driverInvitation.create.mockImplementation(
        ({ data }: any) => Promise.resolve({ ...baseInvitation(), ...data })
      );

      const result = await service.inviteDriver('user-1', {
        email: 'driver@example.com',
      });

      expect(mockPrismaService.driverInvitation.create).toHaveBeenCalled();
      expect(mockMailService.sendDriverInvitation).toHaveBeenCalledWith(
        'driver@example.com',
        'Comercio Uno',
        result.token
      );
    });

    it('rejects when there is already a pending invitation for the same email', async () => {
      mockPrismaService.driverInvitation.findFirst.mockResolvedValue(
        baseInvitation()
      );

      await expect(
        service.inviteDriver('user-1', { email: 'driver@example.com' })
      ).rejects.toThrow(BadRequestException);
      expect(mockPrismaService.driverInvitation.create).not.toHaveBeenCalled();
    });
  });

  describe('cancelInvitation', () => {
    it('cancels a pending invitation owned by the commerce', async () => {
      mockPrismaService.driverInvitation.findUnique.mockResolvedValue(
        baseInvitation()
      );
      mockPrismaService.driverInvitation.update.mockResolvedValue(
        baseInvitation({ status: 'CANCELLED' })
      );

      const result = await service.cancelInvitation('user-1', 'invite-1');

      expect(result.status).toBe('CANCELLED');
    });

    it('rejects cancelling an invitation from another commerce', async () => {
      mockPrismaService.driverInvitation.findUnique.mockResolvedValue(
        baseInvitation({ commerceId: 'other-commerce' })
      );

      await expect(
        service.cancelInvitation('user-1', 'invite-1')
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects cancelling an invitation that is no longer pending', async () => {
      mockPrismaService.driverInvitation.findUnique.mockResolvedValue(
        baseInvitation({ status: 'ACCEPTED' })
      );

      await expect(
        service.cancelInvitation('user-1', 'invite-1')
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('acceptInvitation', () => {
    it('creates a Driver linked to the accepting user and notifies the commerce', async () => {
      mockPrismaService.driverInvitation.findUnique.mockResolvedValue(
        baseInvitation()
      );
      mockPrismaService.driverInvitation.updateMany.mockResolvedValue({
        count: 1,
      });
      mockPrismaService.driver.findUnique.mockResolvedValue(null); // no existing profile for this user
      mockPrismaService.user.findUnique.mockResolvedValue({
        firstName: 'Juan',
        lastName: 'Pérez',
        phone: '+58123',
        email: 'driver@example.com',
        emailVerified: true,
      });
      const createdDriver = baseDriver({ userId: 'user-2' });
      mockPrismaService.driver.create.mockResolvedValue(createdDriver);

      const result = await service.acceptInvitation('token-1', 'user-2');

      expect(result).toEqual(createdDriver);
      expect(mockPrismaService.driverInvitation.update).toHaveBeenCalledWith({
        where: { id: 'invite-1' },
        data: { driverId: createdDriver.id },
      });
      expect(
        mockNotificationsService.notifyDriverInvitationAccepted
      ).toHaveBeenCalledWith('commerce-1', createdDriver.name);
    });

    it('rejects when the invitation does not exist', async () => {
      mockPrismaService.driverInvitation.findUnique.mockResolvedValue(null);

      await expect(
        service.acceptInvitation('bad-token', 'user-2')
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects when the invitation already expired, and marks it EXPIRED', async () => {
      mockPrismaService.driverInvitation.findUnique.mockResolvedValue(
        baseInvitation({ expiresAt: new Date(Date.now() - 1000) })
      );
      mockPrismaService.driverInvitation.updateMany.mockResolvedValue({
        count: 1,
      });

      await expect(
        service.acceptInvitation('token-1', 'user-2')
      ).rejects.toThrow(BadRequestException);
      expect(
        mockPrismaService.driverInvitation.updateMany
      ).toHaveBeenCalledWith({
        where: {
          id: 'invite-1',
          status: 'PENDING',
          expiresAt: { lte: expect.any(Date) },
        },
        data: { status: 'EXPIRED' },
      });
    });

    it('rejects when the verified account email does not match the invitation', async () => {
      mockPrismaService.driverInvitation.findUnique.mockResolvedValue(
        baseInvitation()
      );
      mockPrismaService.user.findUnique.mockResolvedValue({
        firstName: 'Intruso',
        lastName: 'Example',
        phone: null,
        email: 'attacker@example.com',
        emailVerified: true,
      });

      await expect(
        service.acceptInvitation('token-1', 'user-2')
      ).rejects.toThrow(ForbiddenException);
      expect(
        mockPrismaService.driverInvitation.updateMany
      ).not.toHaveBeenCalled();
      expect(mockPrismaService.driver.create).not.toHaveBeenCalled();
    });

    it('rejects an unverified invitation email', async () => {
      mockPrismaService.driverInvitation.findUnique.mockResolvedValue(
        baseInvitation()
      );
      mockPrismaService.user.findUnique.mockResolvedValue({
        firstName: 'Juan',
        lastName: 'Pérez',
        phone: '+58123',
        email: 'driver@example.com',
        emailVerified: false,
      });

      await expect(
        service.acceptInvitation('token-1', 'user-2')
      ).rejects.toThrow(ForbiddenException);
      expect(
        mockPrismaService.driverInvitation.updateMany
      ).not.toHaveBeenCalled();
      expect(mockPrismaService.driver.create).not.toHaveBeenCalled();
    });

    it('rejects a failed conditional invitation claim', async () => {
      mockPrismaService.driverInvitation.findUnique.mockResolvedValue(
        baseInvitation()
      );
      mockPrismaService.user.findUnique.mockResolvedValue({
        firstName: 'Juan',
        lastName: 'Pérez',
        phone: '+58123',
        email: 'driver@example.com',
        emailVerified: true,
      });
      mockPrismaService.driver.findUnique.mockResolvedValue(null);
      mockPrismaService.driverInvitation.updateMany.mockResolvedValue({
        count: 0,
      });

      await expect(
        service.acceptInvitation('token-1', 'user-2')
      ).rejects.toThrow(BadRequestException);
      expect(mockPrismaService.driver.create).not.toHaveBeenCalled();
    });

    it('rejects an already-linked driver account', async () => {
      mockPrismaService.driverInvitation.findUnique.mockResolvedValue(
        baseInvitation()
      );
      mockPrismaService.user.findUnique.mockResolvedValue({
        firstName: 'Juan',
        lastName: 'Pérez',
        phone: '+58123',
        email: 'driver@example.com',
        emailVerified: true,
      });
      mockPrismaService.driver.findUnique.mockResolvedValue(
        baseDriver({ userId: 'user-2' })
      );

      await expect(
        service.acceptInvitation('token-1', 'user-2')
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects when the invitation is not PENDING anymore', async () => {
      mockPrismaService.driverInvitation.findUnique.mockResolvedValue(
        baseInvitation({ status: 'CANCELLED' })
      );

      await expect(
        service.acceptInvitation('token-1', 'user-2')
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('assignDriver — driver assignability', () => {
    function mockDriverLookups(driver: any) {
      // assignDriver hace su propio findUnique de ownership, y luego
      // assertDriverAssignable hace un segundo findUnique con include: user.
      mockPrismaService.driver.findUnique
        .mockResolvedValueOnce(driver)
        .mockResolvedValueOnce(driver);
    }

    beforeEach(() => {
      mockPrismaService.delivery.findUnique.mockResolvedValue({
        id: 'delivery-1',
        commerceId: 'commerce-1',
      });
      mockPrismaService.delivery.update.mockResolvedValue({
        id: 'delivery-1',
        driverId: 'driver-1',
      });
      mockPrismaService.driver.update.mockResolvedValue({ id: 'driver-1' });
      mockPrismaService.delivery.findUniqueOrThrow.mockResolvedValue({
        id: 'delivery-1',
        driverId: 'driver-1',
        orderNumber: 'A-1',
        deliveryAddress: 'Calle 1',
        customerUserId: null,
      });
    });

    it('allows assigning a driver with an approved-KYC linked account', async () => {
      mockDriverLookups(
        baseDriver({ userId: 'user-2', user: { kycStatus: 'APPROVED' } })
      );

      await expect(
        service.assignDriver('user-1', 'delivery-1', 'driver-1')
      ).resolves.toBeDefined();
    });

    it('blocks assigning a driver with a linked account whose KYC is not approved', async () => {
      mockDriverLookups(
        baseDriver({ userId: 'user-2', user: { kycStatus: 'PENDING' } })
      );

      await expect(
        service.assignDriver('user-1', 'delivery-1', 'driver-1')
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows assigning a legacy driver (no account) still within its grace period', async () => {
      mockDriverLookups(
        baseDriver({
          userId: null,
          graceUntil: new Date(Date.now() + 24 * 60 * 60 * 1000),
        })
      );

      await expect(
        service.assignDriver('user-1', 'delivery-1', 'driver-1')
      ).resolves.toBeDefined();
    });

    it('blocks assigning a legacy driver (no account) whose grace period expired', async () => {
      mockDriverLookups(
        baseDriver({ userId: null, graceUntil: new Date(Date.now() - 1000) })
      );

      await expect(
        service.assignDriver('user-1', 'delivery-1', 'driver-1')
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('vincular al cliente por el correo de su cuenta', () => {
    beforeEach(() => {
      mockPrismaService.user.findFirst = jest.fn();
      mockPrismaService.delivery.create = jest.fn(({ data }: any) =>
        Promise.resolve({ id: 'del-1', status: 'PENDING', ...data })
      );
    });

    it('resuelve el correo a la cuenta del cliente', async () => {
      mockPrismaService.user.findFirst.mockResolvedValue({ id: 'cliente-1' });

      await service.createDelivery('owner-1', {
        orderNumber: 'A-1',
        customerName: 'Ana',
        deliveryAddress: 'Calle 1',
        total: 10,
        customerEmail: ' Ana@Correo.com ',
      } as any);

      expect(mockPrismaService.user.findFirst).toHaveBeenCalledWith({
        where: {
          email: { equals: 'Ana@Correo.com', mode: 'insensitive' },
          isActive: true,
          emailVerified: true,
        },
        select: { id: true },
      });
      const { data } = mockPrismaService.delivery.create.mock.calls[0][0];
      expect(data.customerUserId).toBe('cliente-1');
      expect(data).not.toHaveProperty('customerEmail');
    });

    it('rechaza un correo sin cuenta en vez de crear una entrega mal vinculada', async () => {
      mockPrismaService.user.findFirst.mockResolvedValue(null);
      await expect(
        service.createDelivery('owner-1', {
          orderNumber: 'A-1',
          customerName: 'Ana',
          deliveryAddress: 'Calle 1',
          total: 10,
          customerEmail: 'nadie@correo.com',
        } as any)
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(mockPrismaService.delivery.create).not.toHaveBeenCalled();
    });
  });

  describe('el repartidor actualiza su entrega', () => {
    const delivery = (overrides: Partial<any> = {}) => ({
      id: 'del-1',
      commerceId: 'commerce-1',
      driverId: 'driver-1',
      status: 'IN_TRANSIT',
      orderNumber: 'A-1',
      customerPhone: null,
      pickedUpAt: new Date(),
      deliveryCode: '4821',
      ...overrides,
    });

    beforeEach(() => {
      mockPrismaService.driver.findUnique.mockResolvedValue({
        id: 'driver-1',
        userId: 'u-driver',
      });
      // La compuerta atómica (updateMany) aplica los datos; la lectura
      // posterior devuelve la fila ya actualizada.
      mockPrismaService.delivery.findUniqueOrThrow.mockImplementation(() => {
        const [args] = mockPrismaService.delivery.updateMany.mock.calls.at(-1);
        return Promise.resolve({
          id: 'del-1',
          deliveryCode: '4821',
          customerUserId: null,
          failureReason: null,
          ...args.data,
        });
      });
    });

    it('entrega con el código del cliente y registra lo cobrado', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(delivery());

      const res = await service.driverUpdateStatus('u-driver', 'del-1', {
        status: 'DELIVERED' as any,
        deliveryCode: '4821',
        collectedMethod: 'CASH' as any,
        amountCollected: 12.5,
      });

      expect(res.status).toBe('DELIVERED');
      expect(res).not.toHaveProperty('deliveryCode');
      const [args] = mockPrismaService.delivery.updateMany.mock.calls[0];
      expect(args.where).toEqual({ id: 'del-1', status: 'IN_TRANSIT' });
      expect(args.data).toMatchObject({
        status: 'DELIVERED',
        collectedMethod: 'CASH',
      });
      expect(args.data.amountCollected.toString()).toBe('12.5');
      expect(args.data.deliveredAt).toBeInstanceOf(Date);
      // Se libera al repartidor.
      expect(mockPrismaService.driver.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'driver-1' },
          data: { totalDeliveries: { increment: 1 } },
        })
      );
      expect(mockPrismaService.driver.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'driver-1', status: 'ON_DELIVERY' },
        })
      );
    });

    it('avisa al cliente con cuenta de cada paso, con enlace al seguimiento', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(
        delivery({ status: 'PICKING_UP' })
      );
      mockPrismaService.delivery.findUniqueOrThrow.mockResolvedValue({
        id: 'del-1',
        deliveryCode: '4821',
        customerUserId: 'cliente-1',
        failureReason: null,
        status: 'IN_TRANSIT',
      });
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        name: 'Pizzería',
      });

      await service.driverUpdateStatus('u-driver', 'del-1', {
        status: 'IN_TRANSIT' as any,
      });
      await new Promise((r) => setImmediate(r));

      expect(
        (mockNotificationsService as any).notifyCustomerDeliveryStatus
      ).toHaveBeenCalledWith('cliente-1', {
        deliveryId: 'del-1',
        orderNumber: 'A-1',
        commerceName: 'Pizzería',
        status: 'IN_TRANSIT',
        failureReason: null,
      });
    });

    it('sin cliente con cuenta, no hay aviso al cliente', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(
        delivery({ status: 'PICKING_UP' })
      );
      await service.driverUpdateStatus('u-driver', 'del-1', {
        status: 'IN_TRANSIT' as any,
      });
      await new Promise((r) => setImmediate(r));
      expect(
        (mockNotificationsService as any).notifyCustomerDeliveryStatus
      ).not.toHaveBeenCalled();
    });

    it('sin el código correcto no se puede marcar entregada', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(delivery());
      await expect(
        service.driverUpdateStatus('u-driver', 'del-1', {
          status: 'DELIVERED' as any,
          deliveryCode: '0000',
          collectedMethod: 'PREPAID' as any,
        })
      ).rejects.toThrow('código de entrega no coincide');
      expect(mockPrismaService.delivery.updateMany).not.toHaveBeenCalled();
    });

    it('ya pagado: cobro cero sin pedir monto', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(delivery());
      await service.driverUpdateStatus('u-driver', 'del-1', {
        status: 'DELIVERED' as any,
        deliveryCode: '4821',
        collectedMethod: 'PREPAID' as any,
      });
      const [args] = mockPrismaService.delivery.updateMany.mock.calls[0];
      expect(args.data.amountCollected.toString()).toBe('0');
    });

    it('una entrega ya entregada no se vuelve a entregar (no suma dos veces)', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(
        delivery({ status: 'DELIVERED' })
      );
      await expect(
        service.driverUpdateStatus('u-driver', 'del-1', {
          status: 'DELIVERED' as any,
          deliveryCode: '4821',
          collectedMethod: 'PREPAID' as any,
        })
      ).rejects.toThrow('desde el estado actual');
      expect(mockPrismaService.driver.update).not.toHaveBeenCalled();
    });

    it('dos peticiones simultáneas: solo una aplica la transición', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(delivery());
      mockPrismaService.delivery.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(
        service.driverUpdateStatus('u-driver', 'del-1', {
          status: 'DELIVERED' as any,
          deliveryCode: '4821',
          collectedMethod: 'PREPAID' as any,
        })
      ).rejects.toThrow('cambió mientras');
      expect(mockPrismaService.driver.update).not.toHaveBeenCalled();
    });

    it('no se salta pasos (asignada → entregada) ni retrocede', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(
        delivery({ status: 'ASSIGNED' })
      );
      await expect(
        service.driverUpdateStatus('u-driver', 'del-1', {
          status: 'DELIVERED' as any,
          deliveryCode: '4821',
          collectedMethod: 'PREPAID' as any,
        })
      ).rejects.toThrow('desde el estado actual');
    });

    it('fallida exige un motivo', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(delivery());
      await expect(
        service.driverUpdateStatus('u-driver', 'del-1', {
          status: 'FAILED' as any,
          failureReason: 'no',
        })
      ).rejects.toThrow('mínimo 5 caracteres');
    });

    it('otro repartidor no puede tocar la entrega', async () => {
      mockPrismaService.driver.findUnique.mockResolvedValue({
        id: 'driver-2',
        userId: 'u-otro',
      });
      mockPrismaService.delivery.findUnique.mockResolvedValue(delivery());
      await expect(
        service.driverUpdateStatus('u-otro', 'del-1', {
          status: 'FAILED' as any,
          failureReason: 'cliente ausente',
        })
      ).rejects.toThrow('Entrega no encontrada');
    });
  });

  describe('el comercio gestiona sus entregas', () => {
    const row = (o: Partial<any> = {}) => ({
      id: 'del-1',
      commerceId: 'commerce-1',
      driverId: null,
      status: 'PENDING',
      orderNumber: 'A-1',
      customerPhone: null,
      pickedUpAt: null,
      ...o,
    });

    beforeEach(() => {
      mockPrismaService.delivery.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'del-1', ...data })
      );
      mockPrismaService.delivery.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'del-new', ...data })
      );
      mockPrismaService.driver.update.mockResolvedValue({});
      mockPrismaService.delivery.findUniqueOrThrow.mockImplementation(() =>
        Promise.resolve({
          id: 'del-1',
          orderNumber: 'A-1',
          deliveryAddress: 'Calle 1',
          customerUserId: null,
          status: 'ASSIGNED',
          driverId: 'driver-2',
        })
      );
    });

    it('una entrega cerrada no se reabre desde el comercio', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(
        row({ status: 'DELIVERED' })
      );
      await expect(
        service.updateDeliveryStatus('u1', 'del-1', 'PENDING' as any)
      ).rejects.toThrow('ya está cerrada');
      mockPrismaService.delivery.findUnique.mockResolvedValue(
        row({ status: 'CANCELLED' })
      );
      await expect(
        service.updateDeliveryStatus('u1', 'del-1', 'ASSIGNED' as any)
      ).rejects.toThrow('ya está cerrada');
    });

    it('no se puede reasignar una entrega cerrada', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(
        row({ status: 'DELIVERED', driverId: 'driver-1' })
      );
      await expect(
        service.assignDriver('u1', 'del-1', 'driver-2')
      ).rejects.toThrow('ya está cerrada');
      expect(mockPrismaService.delivery.update).not.toHaveBeenCalled();
    });

    it('reasignar libera al repartidor anterior si no tiene otra entrega', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(
        row({ status: 'ASSIGNED', driverId: 'driver-old' })
      );
      const next = baseDriver({ id: 'driver-2' });
      mockPrismaService.driver.findUnique
        .mockResolvedValueOnce(next)
        .mockResolvedValueOnce(next);
      await service.assignDriver('u1', 'del-1', 'driver-2');
      expect(mockPrismaService.driver.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'driver-old', status: 'ON_DELIVERY' },
        })
      );
    });

    it('no libera al repartidor si todavía tiene otra entrega en curso', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(
        row({ status: 'ASSIGNED', driverId: 'driver-old' })
      );
      mockPrismaService.delivery.count.mockResolvedValue(1);
      const next = baseDriver({ id: 'driver-2' });
      mockPrismaService.driver.findUnique
        .mockResolvedValueOnce(next)
        .mockResolvedValueOnce(next);
      await service.assignDriver('u1', 'del-1', 'driver-2');
      expect(mockPrismaService.driver.updateMany).not.toHaveBeenCalled();
    });

    it('borrar una entrega en curso libera al repartidor', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(
        row({ status: 'IN_TRANSIT', driverId: 'driver-1' })
      );
      await service.removeDelivery('u1', 'del-1');
      expect(mockPrismaService.driver.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'driver-1', status: 'ON_DELIVERY' },
        })
      );
    });

    it('crear con repartidor la deja ASIGNADA (si no, el repartidor no puede avanzarla)', async () => {
      mockPrismaService.driver.findUnique
        .mockResolvedValueOnce(baseDriver())
        .mockResolvedValueOnce(baseDriver());
      const res = await service.createDelivery('u1', {
        orderNumber: 'A-9',
        customerName: 'Ana',
        deliveryAddress: 'Calle 1',
        total: 10,
        driverId: 'driver-1',
      } as any);
      expect(res.status).toBe('ASSIGNED');
    });

    it('crear solo permite pendiente o asignada', async () => {
      await expect(
        service.createDelivery('u1', {
          orderNumber: 'A-9',
          customerName: 'Ana',
          deliveryAddress: 'Calle 1',
          total: 10,
          status: 'DELIVERED',
        } as any)
      ).rejects.toThrow('pendiente o asignada');
    });

    it('editar no cambia el estado ni acepta un customerUserId ajeno', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(row());
      await service.updateDelivery('u1', 'del-1', {
        status: 'DELIVERED',
        customerUserId: 'otra-cuenta',
        notes: 'tocar timbre',
      } as any);
      const [args] = mockPrismaService.delivery.update.mock.calls[0];
      expect(args.data).toEqual({ notes: 'tocar timbre' });
    });
  });

  describe('entrega a partir de un pedido del catálogo', () => {
    const order = (o: Partial<any> = {}) => ({
      id: 'abcdef12-0000-0000-0000-000000000000',
      commerceId: 'commerce-1',
      deliveryType: 'HOME_DELIVERY',
      status: 'CONTACTED',
      address: 'Calle 5, casa 3',
      city: 'Casacoima',
      buyerName: 'Ana',
      buyerPhone: '0412-0000000',
      notes: 'tocar timbre',
      totalEstimate: 20,
      deliveryFee: 2.5,
      deliveryZone: 'Centro',
      escrowStatus: 'NONE',
      requesterId: 'buyer-1',
      items: [
        { productName: 'Pan', quantity: 2 },
        { productName: 'Leche', quantity: 1 },
      ],
      delivery: null,
      ...o,
    });

    beforeEach(() => {
      mockPrismaService.delivery.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'del-new', ...data })
      );
    });

    it('copia dirección, total, detalle y vincula al comprador por su cuenta (sin pasarle su teléfono al comercio)', async () => {
      mockPrismaService.catalogOrder.findUnique.mockResolvedValue(order());
      await service.createFromCatalogOrder(
        'u1',
        'abcdef12-0000-0000-0000-000000000000'
      );
      const { data } = mockPrismaService.delivery.create.mock.calls[0][0];
      expect(data).toMatchObject({
        orderNumber: 'C-ABCDEF12',
        customerName: 'Ana',
        deliveryAddress: 'Calle 5, casa 3, Casacoima',
        total: 22.5,
        deliveryFee: 2.5,
        customerUserId: 'buyer-1',
        catalogOrderId: 'abcdef12-0000-0000-0000-000000000000',
        status: 'PENDING',
      });
      expect(data.customerPhone).toBeUndefined();
      expect(data.notes).toContain('2× Pan, 1× Leche');
      expect(data.notes).toContain('Zona: Centro');
      expect(data.notes).toContain('tocar timbre');
      expect(data.deliveryCode).toMatch(/^\d{4}$/);
    });

    it('con pago protegido avisa al repartidor que no cobre', async () => {
      mockPrismaService.catalogOrder.findUnique.mockResolvedValue(
        order({ escrowStatus: 'HELD' })
      );
      await service.createFromCatalogOrder(
        'u1',
        'abcdef12-0000-0000-0000-000000000000'
      );
      expect(
        mockPrismaService.delivery.create.mock.calls[0][0].data.notes
      ).toContain('no cobrar');
    });

    it('con repartidor, nace asignada', async () => {
      mockPrismaService.catalogOrder.findUnique.mockResolvedValue(order());
      mockPrismaService.driver.findUnique.mockResolvedValue(baseDriver());
      const res = await service.createFromCatalogOrder(
        'u1',
        'abcdef12-0000-0000-0000-000000000000',
        'driver-1'
      );
      expect(res.status).toBe('ASSIGNED');
    });

    it('no acepta pedidos de otro comercio, de retiro, cerrados ni sin dirección', async () => {
      const id = 'abcdef12-0000-0000-0000-000000000000';
      mockPrismaService.catalogOrder.findUnique.mockResolvedValueOnce(
        order({ commerceId: 'otro' })
      );
      await expect(
        service.createFromCatalogOrder('u1', id)
      ).rejects.toBeInstanceOf(ForbiddenException);
      mockPrismaService.catalogOrder.findUnique.mockResolvedValueOnce(
        order({ deliveryType: 'PICKUP' })
      );
      await expect(service.createFromCatalogOrder('u1', id)).rejects.toThrow(
        'entrega a domicilio'
      );
      mockPrismaService.catalogOrder.findUnique.mockResolvedValueOnce(
        order({ status: 'CANCELLED' })
      );
      await expect(service.createFromCatalogOrder('u1', id)).rejects.toThrow(
        'cerrado o cancelado'
      );
      mockPrismaService.catalogOrder.findUnique.mockResolvedValueOnce(
        order({ address: ' ', city: null })
      );
      await expect(service.createFromCatalogOrder('u1', id)).rejects.toThrow(
        'dirección'
      );
      mockPrismaService.catalogOrder.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.createFromCatalogOrder('u1', id)
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(mockPrismaService.delivery.create).not.toHaveBeenCalled();
    });

    it('un pedido no genera dos entregas (ya existe, o dos clics a la vez)', async () => {
      const id = 'abcdef12-0000-0000-0000-000000000000';
      mockPrismaService.catalogOrder.findUnique.mockResolvedValueOnce(
        order({ delivery: { id: 'del-1' } })
      );
      await expect(service.createFromCatalogOrder('u1', id)).rejects.toThrow(
        'ya tiene una entrega'
      );
      mockPrismaService.catalogOrder.findUnique.mockResolvedValueOnce(order());
      mockPrismaService.delivery.create.mockRejectedValueOnce({
        code: 'P2002',
      });
      await expect(service.createFromCatalogOrder('u1', id)).rejects.toThrow(
        'ya tiene una entrega'
      );
    });
  });

  describe('avisos de asignación, reasignación segura y día de Caracas', () => {
    const row = (o: Partial<any> = {}) => ({
      id: 'del-1',
      commerceId: 'commerce-1',
      driverId: null,
      status: 'PENDING',
      orderNumber: 'A-1',
      deliveryAddress: 'Calle 1',
      customerUserId: 'cust-1',
      customerPhone: null,
      pickedUpAt: null,
      ...o,
    });
    const flush = () => new Promise((r) => setImmediate(r));

    beforeEach(() => {
      mockPrismaService.delivery.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'del-new', customerUserId: 'cust-1', ...data })
      );
      mockPrismaService.delivery.findUniqueOrThrow.mockResolvedValue(
        row({ status: 'ASSIGNED', driverId: 'driver-2' })
      );
      mockPrismaService.driver.update.mockResolvedValue({});
    });

    it('crear con repartidor con cuenta le avisa a él y al cliente', async () => {
      const d = baseDriver({
        userId: 'u-driver',
        user: { kycStatus: 'APPROVED' },
      });
      mockPrismaService.driver.findUnique.mockResolvedValue(d);
      await service.createDelivery('u1', {
        orderNumber: 'A-9',
        customerName: 'Ana',
        deliveryAddress: 'Calle 1',
        total: 10,
        driverId: 'driver-1',
      } as any);
      await flush();
      expect(
        (mockNotificationsService as any).notifyDriverAssigned
      ).toHaveBeenCalledWith(
        'u-driver',
        expect.objectContaining({ orderNumber: 'A-9', address: 'Calle 1' })
      );
      expect(
        (mockNotificationsService as any).notifyCustomerDeliveryStatus
      ).toHaveBeenCalledWith(
        'cust-1',
        expect.objectContaining({ status: 'ASSIGNED' })
      );
    });

    it('un repartidor sin cuenta no recibe aviso (no hay a quién), el cliente sí', async () => {
      mockPrismaService.driver.findUnique.mockResolvedValue(baseDriver());
      await service.createDelivery('u1', {
        orderNumber: 'A-9',
        customerName: 'Ana',
        deliveryAddress: 'Calle 1',
        total: 10,
        driverId: 'driver-1',
      } as any);
      await flush();
      expect(
        (mockNotificationsService as any).notifyDriverAssigned
      ).not.toHaveBeenCalled();
      expect(
        (mockNotificationsService as any).notifyCustomerDeliveryStatus
      ).toHaveBeenCalled();
    });

    it('un fallo al avisar no rompe la creación', async () => {
      mockPrismaService.driver.findUnique.mockResolvedValue(
        baseDriver({ userId: 'u-driver', user: { kycStatus: 'APPROVED' } })
      );
      (mockNotificationsService as any).notifyDriverAssigned.mockRejectedValue(
        new Error('push caído')
      );
      await expect(
        service.createDelivery('u1', {
          orderNumber: 'A-9',
          customerName: 'Ana',
          deliveryAddress: 'Calle 1',
          total: 10,
          driverId: 'driver-1',
        } as any)
      ).resolves.toMatchObject({ status: 'ASSIGNED' });
    });

    it('reasignar avisa al nuevo repartidor y le quita la entrega al anterior', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(
        row({ status: 'ASSIGNED', driverId: 'driver-old' })
      );
      const next = baseDriver({
        id: 'driver-2',
        userId: 'u-new',
        user: { kycStatus: 'APPROVED' },
      });
      mockPrismaService.driver.findUnique.mockImplementation(({ where }: any) =>
        Promise.resolve(where.id === 'driver-old' ? { userId: 'u-old' } : next)
      );
      await service.assignDriver('u1', 'del-1', 'driver-2');
      await flush();
      expect(
        (mockNotificationsService as any).notifyDriverAssigned
      ).toHaveBeenCalledWith('u-new', expect.any(Object));
      expect(
        (mockNotificationsService as any).notifyDriverUnassigned
      ).toHaveBeenCalledWith(
        'u-old',
        expect.objectContaining({ orderNumber: 'A-1' })
      );
    });

    it('reasignar al mismo repartidor no toca la entrega (no la devuelve a «asignada»)', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(
        row({ status: 'IN_TRANSIT', driverId: 'driver-2' })
      );
      const same = baseDriver({ id: 'driver-2' });
      mockPrismaService.driver.findUnique.mockResolvedValue(same);
      await service.assignDriver('u1', 'del-1', 'driver-2');
      expect(mockPrismaService.delivery.updateMany).not.toHaveBeenCalled();
      expect(
        (mockNotificationsService as any).notifyDriverAssigned
      ).not.toHaveBeenCalled();
    });

    it('si la entrega cambió mientras se asignaba, no la pisa', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(
        row({ status: 'ASSIGNED', driverId: 'driver-old' })
      );
      mockPrismaService.delivery.updateMany.mockResolvedValueOnce({ count: 0 });
      mockPrismaService.driver.findUnique.mockResolvedValue(
        baseDriver({ id: 'driver-2' })
      );
      await expect(
        service.assignDriver('u1', 'del-1', 'driver-2')
      ).rejects.toThrow('cambió mientras');
      expect(mockPrismaService.driver.update).not.toHaveBeenCalled();
    });

    it('las estadísticas de «hoy» y los filtros usan el día de Caracas, no el del servidor', async () => {
      mockPrismaService.delivery.count.mockResolvedValue(0);
      mockPrismaService.driver.count = jest.fn().mockResolvedValue(0);
      await service.getStats('u1');
      const where = mockPrismaService.delivery.count.mock.calls
        .map((c: any[]) => c[0].where.createdAt)
        .find(Boolean);
      // El día de Caracas empieza a las 04:00 UTC y dura exactamente 24 h.
      expect(where.gte.getUTCHours()).toBe(4);
      expect(where.lte.getTime() - where.gte.getTime()).toBe(
        24 * 60 * 60 * 1000 - 1
      );

      mockPrismaService.delivery.findMany.mockClear();
      await service.findAllDeliveries('u1', {
        dateFrom: '2026-12-24',
        dateTo: '2026-12-24',
      } as any);
      const created =
        mockPrismaService.delivery.findMany.mock.calls[0][0].where.createdAt;
      expect(created.gte.toISOString()).toBe('2026-12-24T04:00:00.000Z');
      expect(created.lte.toISOString()).toBe('2026-12-25T03:59:59.999Z');
    });
  });

  describe('foto de prueba de entrega', () => {
    const proofUtil = jest.requireMock(
      '../../domains/operations/delivery/delivery-proof.util'
    );
    const photo = (mimetype = 'image/jpeg') => ({
      mimetype,
      buffer: Buffer.from('x'),
    });
    let writeSpy: jest.SpyInstance;
    beforeEach(() => {
      writeSpy = jest
        .spyOn(fsPromises, 'writeFile')
        .mockResolvedValue(undefined);
      proofUtil.deleteProofFile.mockClear();
      mockPrismaService.driver.findUnique.mockResolvedValue({ id: 'driver-1' });
      mockPrismaService.delivery.findUnique.mockResolvedValue({
        id: 'del-1',
        driverId: 'driver-1',
        status: 'IN_TRANSIT',
        proofPhoto: null,
      });
    });
    afterEach(() => writeSpy.mockRestore());

    it('el repartidor asignado adjunta la foto y queda guardado el nombre', async () => {
      const res = await service.uploadProof('u-drv', 'del-1', photo());
      expect(res).toEqual({ hasProof: true });
      expect(writeSpy).toHaveBeenCalledTimes(1);
      const data = mockPrismaService.delivery.update.mock.calls[0][0].data;
      expect(data.proofPhoto).toMatch(/^\d+-\d+\.jpg$/);
    });

    it('al reemplazar, borra la foto anterior', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue({
        id: 'del-1',
        driverId: 'driver-1',
        status: 'DELIVERED',
        proofPhoto: 'vieja.jpg',
      });
      await service.uploadProof('u-drv', 'del-1', photo('image/png'));
      expect(proofUtil.deleteProofFile).toHaveBeenCalledWith('vieja.jpg');
    });

    it('otro repartidor (o una cuenta sin perfil) no puede adjuntar', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue({
        id: 'del-1',
        driverId: 'otro',
        status: 'IN_TRANSIT',
        proofPhoto: null,
      });
      await expect(
        service.uploadProof('u-drv', 'del-1', photo())
      ).rejects.toThrow('Entrega no encontrada');
      mockPrismaService.driver.findUnique.mockResolvedValue(null);
      await expect(
        service.uploadProof('u-x', 'del-1', photo())
      ).rejects.toThrow('Entrega no encontrada');
      expect(writeSpy).not.toHaveBeenCalled();
    });

    it('una entrega cancelada o fallida no admite foto', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue({
        id: 'del-1',
        driverId: 'driver-1',
        status: 'CANCELLED',
        proofPhoto: null,
      });
      await expect(
        service.uploadProof('u-drv', 'del-1', photo())
      ).rejects.toThrow('ya no admite foto');
      expect(writeSpy).not.toHaveBeenCalled();
    });

    it('rechaza tipos que no son imagen (gif, pdf, html)', async () => {
      for (const t of ['image/gif', 'application/pdf', 'text/html']) {
        await expect(
          service.uploadProof('u-drv', 'del-1', photo(t))
        ).rejects.toThrow('Solo se permiten imágenes');
      }
      expect(writeSpy).not.toHaveBeenCalled();
    });

    it('si falla guardar en la base, borra el archivo recién escrito', async () => {
      mockPrismaService.delivery.update.mockRejectedValue(new Error('db'));
      await expect(
        service.uploadProof('u-drv', 'del-1', photo())
      ).rejects.toThrow('db');
      expect(proofUtil.deleteProofFile).toHaveBeenCalledTimes(1);
    });
  });

  describe('el repartidor toma entregas pendientes', () => {
    const flush = () => new Promise((r) => setImmediate(r));
    const myDriver = (over: Partial<any> = {}) =>
      baseDriver({
        userId: 'u-drv',
        status: 'AVAILABLE',
        user: { kycStatus: 'APPROVED' },
        ...over,
      });
    const claimedDelivery = {
      id: 'del-1',
      orderNumber: 'E-1',
      deliveryAddress: 'Curiapo, calle 3',
      customerUserId: 'u-cli',
      commerceId: 'commerce-1',
    };

    it('una cuenta que no es repartidor no puede tomar nada', async () => {
      mockPrismaService.driver.findUnique.mockResolvedValue(null);
      await expect(service.claimDelivery('u1', 'del-1')).rejects.toThrow(
        'no está vinculada como repartidor'
      );
      expect(mockPrismaService.delivery.updateMany).not.toHaveBeenCalled();
    });

    it('sin KYC aprobado tampoco (misma regla que al asignarle)', async () => {
      mockPrismaService.driver.findUnique.mockResolvedValue(
        myDriver({ user: { kycStatus: 'PENDING' } })
      );
      await expect(service.claimDelivery('u-drv', 'del-1')).rejects.toThrow(
        'verificar su identidad'
      );
      expect(mockPrismaService.delivery.updateMany).not.toHaveBeenCalled();
    });

    it('con una entrega en curso o fuera de servicio no acapara otra', async () => {
      mockPrismaService.driver.findUnique.mockResolvedValue(
        myDriver({ status: 'ON_DELIVERY' })
      );
      await expect(service.claimDelivery('u-drv', 'del-1')).rejects.toThrow(
        'Termina tu entrega en curso'
      );
      mockPrismaService.driver.findUnique.mockResolvedValue(
        myDriver({ status: 'ON_BREAK' })
      );
      await expect(service.claimDelivery('u-drv', 'del-1')).rejects.toThrow(
        'Ponte disponible'
      );
      expect(mockPrismaService.delivery.updateMany).not.toHaveBeenCalled();
    });

    it('toma solo una pendiente y sin repartidor de SU comercio, y queda ocupado', async () => {
      mockPrismaService.driver.findUnique.mockResolvedValue(myDriver());
      mockPrismaService.delivery.findUniqueOrThrow.mockResolvedValue({
        ...claimedDelivery,
        status: 'ASSIGNED',
        driver: { id: 'driver-1' },
      });
      const res = await service.claimDelivery('u-drv', 'del-1');
      expect(mockPrismaService.delivery.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'del-1',
          commerceId: 'commerce-1',
          status: 'PENDING',
          driverId: null,
        },
        data: { driverId: 'driver-1', status: 'ASSIGNED' },
      });
      expect(mockPrismaService.driver.update).toHaveBeenCalledWith({
        where: { id: 'driver-1' },
        data: { status: 'ON_DELIVERY' },
      });
      expect(res.id).toBe('del-1');
    });

    it('avisa al comercio y al cliente, pero no al repartidor que la tomó', async () => {
      mockPrismaService.driver.findUnique.mockResolvedValue(myDriver());
      mockPrismaService.delivery.findUniqueOrThrow.mockResolvedValue({
        ...claimedDelivery,
        status: 'ASSIGNED',
        driver: { id: 'driver-1' },
      });
      await service.claimDelivery('u-drv', 'del-1');
      await flush();
      expect(
        (mockNotificationsService as any).notifyDeliveryStatusChange
      ).toHaveBeenCalledWith('commerce-1', 'E-1', 'ASSIGNED');
      expect(
        (mockNotificationsService as any).notifyCustomerDeliveryStatus
      ).toHaveBeenCalledWith(
        'u-cli',
        expect.objectContaining({ status: 'ASSIGNED' })
      );
      expect(
        (mockNotificationsService as any).notifyDriverAssigned
      ).not.toHaveBeenCalled();
    });

    it('si otro repartidor (o el comercio) la ganó, 409 y no queda ocupado', async () => {
      mockPrismaService.driver.findUnique.mockResolvedValue(myDriver());
      mockPrismaService.delivery.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.claimDelivery('u-drv', 'del-1')).rejects.toThrow(
        'Otro repartidor ya tomó esta entrega'
      );
      expect(mockPrismaService.driver.update).not.toHaveBeenCalled();
    });

    it('la lista trae las pendientes sin repartidor de su comercio y sin datos del cliente', async () => {
      mockPrismaService.driver.findUnique.mockResolvedValue(myDriver());
      mockPrismaService.delivery.findMany.mockResolvedValue([
        {
          id: 'del-1',
          orderNumber: 'E-1',
          deliveryAddress: 'Curiapo',
          deliveryFee: 2,
          estimatedTime: 20,
          createdAt: new Date(),
          commerce: { name: 'Comercio Uno' },
        },
      ]);
      const res = await service.listClaimable('u-drv');
      const arg = mockPrismaService.delivery.findMany.mock.calls[0][0];
      expect(arg.where).toEqual({
        commerceId: 'commerce-1',
        status: 'PENDING',
        driverId: null,
      });
      expect(arg.select).not.toHaveProperty('customerName');
      expect(arg.select).not.toHaveProperty('customerPhone');
      expect(res.data[0]).toMatchObject({
        id: 'del-1',
        commerceName: 'Comercio Uno',
      });
    });

    it('una entrega nueva sin repartidor avisa a los libres y verificados del comercio', async () => {
      mockPrismaService.driver.findMany.mockResolvedValue([
        { userId: 'u-a' },
        { userId: 'u-b' },
      ]);
      (service as any).notifyAvailableDrivers(
        { ...claimedDelivery, deliveryFee: 2.5 },
        'commerce-1'
      );
      await flush();
      expect(mockPrismaService.driver.findMany.mock.calls[0][0].where).toEqual({
        commerceId: 'commerce-1',
        isActive: true,
        status: 'AVAILABLE',
        userId: { not: null },
        user: { is: { kycStatus: 'APPROVED' } },
      });
      expect(
        (mockNotificationsService as any).notifyDeliveryAvailable
      ).toHaveBeenCalledTimes(2);
      expect(
        (mockNotificationsService as any).notifyDeliveryAvailable
      ).toHaveBeenCalledWith(
        'u-a',
        expect.objectContaining({ orderNumber: 'E-1', fee: 2.5 })
      );
    });
  });

  describe('aviso de rendición al repartidor', () => {
    it('le avisa a su cuenta con lo recibido y la diferencia con dos decimales', async () => {
      mockPrismaService.driver.findUnique.mockResolvedValue({
        userId: 'u-drv',
      });
      await service.notifyDriverSettlement({
        driverId: 'drv-1',
        commerceId: 'commerce-1',
        driverEarnings: { toFixed: (n: number) => (2).toFixed(n) },
        cashReceived: { toFixed: (n: number) => (12).toFixed(n) },
        difference: { toFixed: (n: number) => (-3).toFixed(n) },
      });
      expect(
        (mockNotificationsService as any).notifyDriverSettlement
      ).toHaveBeenCalledWith('u-drv', {
        commerceName: 'Comercio Uno',
        earnings: '2.00',
        cashReceived: '12.00',
        difference: '-3.00',
      });
    });

    it('un repartidor sin cuenta no recibe aviso', async () => {
      mockPrismaService.driver.findUnique.mockResolvedValue({ userId: null });
      await service.notifyDriverSettlement({
        driverId: 'drv-1',
        commerceId: 'commerce-1',
        driverEarnings: { toFixed: () => '0.00' },
        cashReceived: { toFixed: () => '0.00' },
        difference: { toFixed: () => '0.00' },
      });
      expect(
        (mockNotificationsService as any).notifyDriverSettlement
      ).not.toHaveBeenCalled();
    });
  });

  describe('cancelForCatalogOrder (el pedido se canceló)', () => {
    const flush = () => new Promise((r) => setImmediate(r));
    const open = (o: Partial<any> = {}) => ({
      id: 'del-1',
      status: 'ASSIGNED',
      driverId: 'drv-1',
      pickedUpAt: null,
      orderNumber: 'C-AB12',
      customerPhone: null,
      deliveryCode: null,
      commerceId: 'commerce-1',
      driver: { userId: 'u-driver' },
      ...o,
    });

    beforeEach(() => {
      (mockNotificationsService as any).notifyDriverDeliveryCancelled = jest
        .fn()
        .mockResolvedValue(undefined);
      mockPrismaService.delivery.findUniqueOrThrow.mockResolvedValue({
        id: 'del-1',
        status: 'CANCELLED',
        customerUserId: null,
        failureReason: 'El pedido se canceló',
      });
    });

    it('cancela la entrega abierta, libera al repartidor y le avisa', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(open());
      const res = await service.cancelForCatalogOrder(
        'order-1',
        'El pedido se canceló'
      );
      await flush();
      expect(res).toEqual({ cancelled: true });
      expect(mockPrismaService.delivery.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { catalogOrderId: 'order-1' } })
      );
      expect(mockPrismaService.delivery.updateMany).toHaveBeenCalledWith({
        where: { id: 'del-1', status: 'ASSIGNED' },
        data: expect.objectContaining({
          status: 'CANCELLED',
          failureReason: 'El pedido se canceló',
        }),
      });
      expect(mockPrismaService.driver.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: 'AVAILABLE' } })
      );
      expect(
        (mockNotificationsService as any).notifyDriverDeliveryCancelled
      ).toHaveBeenCalledWith('u-driver', { orderNumber: 'C-AB12' });
    });

    it('sin entrega ligada no hace nada', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(null);
      expect(await service.cancelForCatalogOrder('o', 'x')).toEqual({
        cancelled: false,
      });
      expect(mockPrismaService.delivery.updateMany).not.toHaveBeenCalled();
    });

    it.each(['DELIVERED', 'CANCELLED', 'FAILED'])(
      'una entrega %s no se toca',
      async (status) => {
        mockPrismaService.delivery.findUnique.mockResolvedValue(
          open({ status })
        );
        expect(await service.cancelForCatalogOrder('o', 'x')).toEqual({
          cancelled: false,
        });
        expect(mockPrismaService.delivery.updateMany).not.toHaveBeenCalled();
      }
    );

    it('sin repartidor asignado cancela sin avisar a nadie', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(
        open({ status: 'PENDING', driverId: null, driver: null })
      );
      expect(await service.cancelForCatalogOrder('o', 'x')).toEqual({
        cancelled: true,
      });
      await flush();
      expect(
        (mockNotificationsService as any).notifyDriverDeliveryCancelled
      ).not.toHaveBeenCalled();
    });

    it('repartidor sin cuenta: se cancela y no hay a quién avisar', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(
        open({ driver: { userId: null } })
      );
      expect(await service.cancelForCatalogOrder('o', 'x')).toEqual({
        cancelled: true,
      });
      await flush();
      expect(
        (mockNotificationsService as any).notifyDriverDeliveryCancelled
      ).not.toHaveBeenCalled();
    });

    it('nunca lanza: si falla, devuelve cancelled false', async () => {
      mockPrismaService.delivery.findUnique.mockRejectedValue(
        new Error('db caída')
      );
      await expect(service.cancelForCatalogOrder('o', 'x')).resolves.toEqual({
        cancelled: false,
      });
    });

    it('si otra petición cambió el estado antes, no lanza', async () => {
      mockPrismaService.delivery.findUnique.mockResolvedValue(open());
      mockPrismaService.delivery.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.cancelForCatalogOrder('o', 'x')).resolves.toEqual({
        cancelled: false,
      });
    });
  });
});
