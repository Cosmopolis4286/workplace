import { Test, TestingModule } from '@nestjs/testing';
import {
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { ServicesService } from '../../domains/commerce-core/services/services.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../../domains/engagement/notifications/notifications.service';
import {
  PlatformFeesFacade,
  PLATFORM_FEES_FACADE,
} from '../../domains/money/platform-fees/platform-fees.facade';
import {
  PlanLimitsFacade,
  PLAN_LIMITS_FACADE,
} from '../../domains/money/plans/plan-limits.facade';
import {
  ReputationFacade,
  REPUTATION_FACADE,
} from '../../domains/reputation/reputation.facade';
import { InsufficientEscrowFundsError } from '../../domains/money/wallets/wallet.errors';
import {
  EscrowFacade,
  ESCROW_FACADE,
} from '../../domains/money/escrow/escrow.facade';
import { CategoryScopeService } from '../../common/category-scope/category-scope.service';
import { ServiceLeadFeeService } from '../../domains/commerce-core/services/service-lead-fee.service';
import { money } from '../money-matcher';

describe('ServicesService — service request status transitions', () => {
  // Estas pruebas cubren el Pago Protegido encendido; el modo apagado (por
  // defecto) se prueba en protected-payments-disabled.test.ts.
  const previousProtectedPayments = process.env.PROTECTED_PAYMENTS_ENABLED;
  beforeAll(() => {
    process.env.PROTECTED_PAYMENTS_ENABLED = 'true';
  });
  afterAll(() => {
    if (previousProtectedPayments === undefined) {
      delete process.env.PROTECTED_PAYMENTS_ENABLED;
    } else {
      process.env.PROTECTED_PAYMENTS_ENABLED = previousProtectedPayments;
    }
  });

  let service: ServicesService;
  let mockPrismaService: any;
  let mockNotificationsService: Partial<NotificationsService>;
  let mockPlatformFeesService: Partial<PlatformFeesFacade>;
  let mockPlanLimitsService: Partial<PlanLimitsFacade>;
  let mockEscrowService: Partial<EscrowFacade>;
  let mockReputationService: Partial<ReputationFacade>;
  let mockLeadFees: {
    isEnabled: jest.Mock;
    chargeSuccessFeeInCredits: jest.Mock;
    quote: jest.Mock;
    accept: jest.Mock;
  };

  function baseRequest(overrides: Partial<any> = {}) {
    return {
      id: 'req-1',
      providerId: 'provider-1',
      providerName: 'Proveedor Uno',
      requesterId: 'client-1',
      clientName: 'Cliente Uno',
      serviceName: 'Servicio Uno',
      status: 'PENDING',
      price: null,
      platformFeePayer: null,
      ...overrides,
    };
  }

  beforeEach(async () => {
    mockPrismaService = {
      service: { findUnique: jest.fn() },
      serviceInquiry: {
        findUnique: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findFirst: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
        create: jest
          .fn()
          .mockImplementation(({ data }) => Promise.resolve(data)),
        findMany: jest.fn().mockResolvedValue([]),
      },
      serviceRequest: {
        findUnique: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
        create: jest
          .fn()
          .mockImplementation(({ data }) => Promise.resolve(data)),
        findMany: jest.fn().mockResolvedValue([]),
        groupBy: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest
          .fn()
          .mockImplementation(({ data }) => Promise.resolve({ ...data })),
      },
      review: {
        groupBy: jest.fn().mockResolvedValue([]),
        findMany: jest.fn().mockResolvedValue([]),
      },
      escrowFundingReport: { findMany: jest.fn().mockResolvedValue([]) },
      serviceRequestStatusHistory: {
        create: jest.fn().mockResolvedValue({}),
      },
      serviceRequestEtaHistory: {
        create: jest.fn().mockResolvedValue({}),
      },
      serviceRequestPriceHistory: {
        create: jest.fn().mockResolvedValue({}),
      },
      escrowDispute: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
      },
      serviceRequestPriceChangeProposal: {
        create: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest
          .fn()
          .mockImplementation(({ data }) => Promise.resolve({ ...data })),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'proposal-1' }),
      },
      serviceRequestItem: {
        create: jest.fn(),
        aggregate: jest.fn().mockResolvedValue({ _max: { sortOrder: null } }),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({
          username: 'proveedor1',
          firstName: 'Cliente',
          lastName: 'Uno',
          email: 'cliente@example.com',
        }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      // Acepta tanto un arreglo de operaciones como un callback interactivo.
      $transaction: jest.fn((arg: any) =>
        typeof arg === 'function' ? arg(mockPrismaService) : Promise.all(arg)
      ),
    };

    mockNotificationsService = {
      notifyNewServiceRequest: jest.fn().mockResolvedValue(undefined),
      notifyNewServiceInquiry: jest.fn().mockResolvedValue(undefined),
      notifyServiceInquiryResponded: jest.fn().mockResolvedValue(undefined),
      notifyServiceInquiryClosed: jest.fn().mockResolvedValue(undefined),
      notifyServiceRequestStatusChanged: jest.fn().mockResolvedValue(undefined),
      notifyServiceRequestCancelledByProvider: jest
        .fn()
        .mockResolvedValue(undefined),
      notifyServiceRequestExpired: jest.fn().mockResolvedValue(undefined),
      notifyServiceRequestEtaChanged: jest.fn().mockResolvedValue(undefined),
      notifyServiceRequestRejected: jest.fn().mockResolvedValue(undefined),
      notifyServiceRequestCancelled: jest.fn().mockResolvedValue(undefined),
      notifyReviewReminder: jest.fn().mockResolvedValue(undefined),
      notifyPriceChangeProposed: jest.fn().mockResolvedValue(undefined),
      notifyPriceChangeApproved: jest.fn().mockResolvedValue(undefined),
      notifyPriceChangeRejected: jest.fn().mockResolvedValue(undefined),
      notifyPriceChangeApprovedPendingFunds: jest
        .fn()
        .mockResolvedValue(undefined),
      notifyPriceChangeProposalInvalidated: jest
        .fn()
        .mockResolvedValue(undefined),
      notifyEscrowDisputeOpened: jest.fn().mockResolvedValue(undefined),
      notifyServiceRequestRequesterCompleted: jest
        .fn()
        .mockResolvedValue(undefined),
      notifyServiceRequestProviderCompleted: jest
        .fn()
        .mockResolvedValue(undefined),
      notifyServiceRequestAutoClosed: jest.fn().mockResolvedValue(undefined),
      notifyGuaranteeExpired: jest.fn().mockResolvedValue(undefined),
    } as any;

    mockPlatformFeesService = {
      resolveFeeConfig: jest.fn().mockResolvedValue(null),
      calculateFee: jest.fn(),
      chargeProviderFee: jest.fn().mockResolvedValue(null),
    };

    mockPlanLimitsService = {
      assertServiceLimit: jest.fn().mockResolvedValue(undefined),
      assertServiceRequestLimit: jest.fn().mockResolvedValue(undefined),
    };

    mockEscrowService = {
      hold: jest.fn().mockResolvedValue({}),
      release: jest.fn().mockResolvedValue({}),
      getByEntity: jest.fn().mockResolvedValue(null),
      refund: jest.fn().mockResolvedValue({}),
      openDispute: jest.fn().mockResolvedValue({}),
      resolveDispute: jest.fn(),
    };

    mockReputationService = {
      recalculate: jest.fn().mockResolvedValue(undefined),
      getScore: jest.fn().mockResolvedValue(null),
    };

    // Créditos de uso apagados por defecto: el flujo de siempre.
    mockLeadFees = {
      isEnabled: jest.fn().mockReturnValue(false),
      chargeSuccessFeeInCredits: jest.fn().mockResolvedValue(false),
      quote: jest.fn(),
      accept: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ServicesService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: NotificationsService, useValue: mockNotificationsService },
        { provide: PLATFORM_FEES_FACADE, useValue: mockPlatformFeesService },
        { provide: PLAN_LIMITS_FACADE, useValue: mockPlanLimitsService },
        { provide: ESCROW_FACADE, useValue: mockEscrowService },
        { provide: REPUTATION_FACADE, useValue: mockReputationService },
        { provide: ServiceLeadFeeService, useValue: mockLeadFees },
        {
          provide: CategoryScopeService,
          useValue: {
            isVisibleForCategory: jest.fn(),
            filterByCategory: jest.fn(),
            getUserCategoryId: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<ServicesService>(ServicesService);
  });

  describe('getMyServiceRequestsStats: ingresos del mes en hora de Caracas', () => {
    it('suma lo cerrado este mes y el mes anterior por separado, con moneda y período', async () => {
      mockPrismaService.serviceRequest.count.mockResolvedValue(4);
      mockPrismaService.serviceRequest.findMany
        // Cerradas este mes
        .mockResolvedValueOnce([{ price: 8 }, { price: 12 }])
        // Cerradas el mes anterior
        .mockResolvedValueOnce([{ price: 30 }]);

      const result = await service.getMyServiceRequestsStats('provider-1');

      expect(result).toEqual(
        expect.objectContaining({
          total: 4,
          totalRevenue: 20,
          avgTicket: 10,
          completedThisMonth: 2,
          previousRevenue: 30,
          currency: 'USD',
        })
      );
      expect(result.period.timeZone).toBe('America/Caracas');

      const calls = mockPrismaService.serviceRequest.findMany.mock.calls;
      const month = calls[0][0].where.statusUpdatedAt;
      const previous = calls[1][0].where.statusUpdatedAt;
      // El mes anterior termina exactamente donde empieza este.
      expect(previous.lt.getTime()).toBe(month.gte.getTime());
      expect(previous.gte.getTime()).toBeLessThan(previous.lt.getTime());
    });

    it('sin cierres: ingresos y ticket promedio en cero', async () => {
      mockPrismaService.serviceRequest.count.mockResolvedValue(0);
      mockPrismaService.serviceRequest.findMany.mockResolvedValue([]);
      const result = await service.getMyServiceRequestsStats('provider-1');
      expect(result).toEqual(
        expect.objectContaining({
          totalRevenue: 0,
          avgTicket: 0,
          completedThisMonth: 0,
          previousRevenue: 0,
        })
      );
    });
  });

  describe('conversión explícita de consulta a contratación', () => {
    it('crea una contratación con datos canónicos y marca la consulta como CONVERTED', async () => {
      const tx = {
        serviceInquiry: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'inquiry-1',
            requesterId: 'client-1',
            providerId: 'provider-1',
            status: 'RESPONDED',
            modality: 'REMOTE',
            preferredDate: new Date('2099-12-10T12:00:00.000Z'),
            preferredTime: null,
            address: 'Dirección reservada',
            city: 'Caracas',
            clientPhone: '+584121234567',
            message: 'Necesito el servicio',
            providerResponse: 'Disponible',
            service: {
              id: 'service-1',
              userId: 'provider-1',
              status: 'ACTIVE',
              name: 'Servicio canónico',
              price: 25,
              priceUnit: 'hora',
              modalities: ['REMOTE'],
              user: { firstName: 'Proveedor', lastName: 'Uno' },
            },
          }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        serviceRequest: {
          findUnique: jest.fn().mockResolvedValue(null),
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest
            .fn()
            .mockImplementation(({ data }) => Promise.resolve(data)),
        },
        user: {
          findUnique: jest.fn().mockResolvedValue({
            firstName: 'Cliente',
            lastName: 'Uno',
            email: 'cliente@example.com',
            isActive: true,
          }),
        },
      };
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(null);
      mockPrismaService.serviceInquiry.findUnique.mockResolvedValue({
        providerId: 'provider-1',
        requesterId: 'client-1',
      });
      mockPrismaService.$transaction.mockImplementation((callback: any) =>
        callback(tx)
      );

      const result = await service.convertServiceInquiryToRequest(
        'inquiry-1',
        'client-1',
        {}
      );

      expect(tx.serviceInquiry.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'inquiry-1',
          requesterId: 'client-1',
          status: { in: ['OPEN', 'RESPONDED'] },
        },
        data: { status: 'CONVERTED' },
      });
      expect(tx.serviceRequest.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          inquiryId: 'inquiry-1',
          serviceName: 'Servicio canónico',
          providerId: 'provider-1',
          clientName: 'Cliente Uno',
          clientPhone: '+584121234567',
          price: 25,
          priceUnit: 'hora',
          requesterId: 'client-1',
        }),
        include: { items: true },
      });
      expect(result.alreadyApplied).toBe(false);
      expect(
        mockNotificationsService.notifyNewServiceRequest
      ).toHaveBeenCalledWith('provider-1', 'Cliente Uno', 'Servicio canónico');
    });

    it('rechaza convertir si ya hay una solicitud en curso para ese servicio', async () => {
      const tx = {
        serviceInquiry: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'inquiry-1',
            requesterId: 'client-1',
            providerId: 'provider-1',
            status: 'RESPONDED',
            modality: null,
            preferredDate: new Date('2099-12-10T12:00:00.000Z'),
            preferredTime: null,
            clientPhone: '+584121234567',
            service: {
              id: 'service-1',
              userId: 'provider-1',
              status: 'ACTIVE',
              name: 'Servicio',
              price: 25,
              priceUnit: 'hora',
              modalities: [],
              user: { firstName: 'P', lastName: 'U' },
            },
          }),
          updateMany: jest.fn(),
        },
        serviceRequest: {
          findUnique: jest.fn().mockResolvedValue(null),
          findFirst: jest.fn().mockResolvedValue({ id: 'open-1' }),
          create: jest.fn(),
        },
        user: {
          findUnique: jest.fn().mockResolvedValue({
            firstName: 'C',
            lastName: 'U',
            email: 'c@example.com',
            isActive: true,
          }),
        },
      };
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(null);
      mockPrismaService.serviceInquiry.findUnique.mockResolvedValue({
        providerId: 'provider-1',
        requesterId: 'client-1',
      });
      mockPrismaService.$transaction.mockImplementation((callback: any) =>
        callback(tx)
      );

      await expect(
        service.convertServiceInquiryToRequest('inquiry-1', 'client-1', {})
      ).rejects.toThrow(BadRequestException);
      expect(tx.serviceInquiry.updateMany).not.toHaveBeenCalled();
      expect(tx.serviceRequest.create).not.toHaveBeenCalled();
    });

    it('devuelve la contratación existente sin duplicarla', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue({
        id: 'request-1',
        inquiryId: 'inquiry-1',
        requesterId: 'client-1',
      });
      await expect(
        service.convertServiceInquiryToRequest('inquiry-1', 'client-1', {})
      ).resolves.toEqual(
        expect.objectContaining({ id: 'request-1', alreadyApplied: true })
      );
      expect(mockPrismaService.$transaction).not.toHaveBeenCalled();
    });

    it('rechaza convertir una consulta de otro cliente', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(null);
      mockPrismaService.serviceInquiry.findUnique.mockResolvedValue({
        providerId: 'provider-1',
        requesterId: 'someone-else',
      });
      await expect(
        service.convertServiceInquiryToRequest('inquiry-1', 'client-1', {})
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('trackEvent (métricas públicas)', () => {
    beforeEach(() => {
      mockPrismaService.service.findUnique.mockResolvedValue({
        id: 'service-1',
        userId: 'provider-1',
      });
      mockPrismaService.serviceEvent = {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
      };
    });

    it('un anónimo sin sesión no suma eventos (no hay cómo deduplicar)', async () => {
      await service.trackEvent('service-1', 'VIEW' as any);
      expect(mockPrismaService.serviceEvent.create).not.toHaveBeenCalled();
    });

    it('con sesión suma uno por hora; el dueño no suma', async () => {
      await service.trackEvent('service-1', 'VIEW' as any, undefined, 'sess-1');
      expect(mockPrismaService.serviceEvent.create).toHaveBeenCalledWith({
        data: { serviceId: 'service-1', type: 'VIEW', viewerId: 's:sess-1' },
      });
      mockPrismaService.serviceEvent.create.mockClear();

      mockPrismaService.serviceEvent.findFirst.mockResolvedValue({ id: 'e1' });
      await service.trackEvent('service-1', 'VIEW' as any, undefined, 'sess-1');
      expect(mockPrismaService.serviceEvent.create).not.toHaveBeenCalled();

      await service.trackEvent('service-1', 'VIEW' as any, 'provider-1');
      expect(mockPrismaService.serviceEvent.create).not.toHaveBeenCalled();
    });
  });

  describe('disputa con motivo que no es texto', () => {
    it('responde 400, no un error de servidor', async () => {
      await expect(
        service.disputeServiceRequest('req-1', 'client-1', { x: 1 } as any)
      ).rejects.toThrow('mínimo 10 caracteres');
    });
  });

  describe('consultas preliminares y datos canónicos', () => {
    describe('cuenta del prestador suspendida', () => {
      const suspended = {
        id: 'service-1',
        userId: 'provider-1',
        status: 'ACTIVE',
        modalities: ['REMOTE'],
        user: { firstName: 'P', lastName: 'U', isActive: false },
      };

      it('no recibe consultas', async () => {
        mockPrismaService.service.findUnique.mockResolvedValue(suspended);
        await expect(
          service.createServiceInquiry(
            { serviceId: 'service-1', modality: 'REMOTE' } as any,
            'client-1'
          )
        ).rejects.toThrow('ya no está disponible');
        expect(mockPrismaService.serviceInquiry.create).not.toHaveBeenCalled();
      });

      it('no recibe solicitudes', async () => {
        mockPrismaService.service.findUnique.mockResolvedValue(suspended);
        await expect(
          service.createServiceRequest(
            {
              serviceId: 'service-1',
              preferredDate: '2099-12-20',
              clientPhone: '+584121234567',
            } as any,
            'client-1'
          )
        ).rejects.toThrow('ya no está disponible');
        expect(mockPrismaService.serviceRequest.create).not.toHaveBeenCalled();
      });

      it('el catálogo público solo lista servicios de cuentas activas', async () => {
        mockPrismaService.service.findMany = jest.fn().mockResolvedValue([]);
        mockPrismaService.service.count = jest.fn().mockResolvedValue(0);
        await service.getCatalogServices({} as any);
        expect(mockPrismaService.service.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({ user: { isActive: true } }),
          })
        );
      });

      it('la búsqueda exige cada palabra en algún campo (AND de ORs)', async () => {
        mockPrismaService.service.findMany = jest.fn().mockResolvedValue([]);
        mockPrismaService.service.count = jest.fn().mockResolvedValue(0);
        await service.getCatalogServices({ search: 'plomero urgente' } as any);
        const where = mockPrismaService.service.findMany.mock.calls[0][0].where;
        expect(where.AND).toHaveLength(2);
        expect(where.AND[0].OR[0]).toEqual({
          name: { contains: 'plomero', mode: 'insensitive' },
        });
        expect(where.OR).toBeUndefined();
      });

      it('la parroquia filtra primero y, sin resultados, sube a la ciudad', async () => {
        mockPrismaService.service.count = jest
          .fn()
          .mockResolvedValueOnce(0) // parroquia sin servicios presenciales
          .mockResolvedValueOnce(1) // ciudad sí
          .mockResolvedValue(1);
        mockPrismaService.service.findMany = jest
          .fn()
          .mockResolvedValue([{ id: 's1', user: { id: 'u1' } }]);
        const res: any = await service.getCatalogServices({
          parish: 'Sierra Imataca',
          city: 'El Triunfo',
          municipality: 'Casacoima',
          state: 'Delta Amacuro',
          sort: 'newest',
        } as any);
        const counts = mockPrismaService.service.count.mock.calls;
        expect(counts[0][0].where.user).toMatchObject({
          parish: { equals: 'Sierra Imataca', mode: 'insensitive' },
        });
        expect(counts[1][0].where.user).toMatchObject({
          city: { equals: 'El Triunfo', mode: 'insensitive' },
        });
        expect(res.locationTier).toBe('city');
        // Los remotos se suman al nivel elegido.
        const finalWhere =
          mockPrismaService.service.findMany.mock.calls[0][0].where;
        expect(JSON.stringify(finalWhere.AND)).toContain('"has":"REMOTE"');
      });

      it('solo con municipio filtra por municipio', async () => {
        mockPrismaService.service.findMany = jest
          .fn()
          .mockResolvedValue([{ id: 's1', user: { id: 'u1' } }]);
        mockPrismaService.service.count = jest.fn().mockResolvedValue(1);
        const res: any = await service.getCatalogServices({
          municipality: 'Casacoima',
          sort: 'newest',
        } as any);
        expect(
          mockPrismaService.service.count.mock.calls[0][0].where.user
        ).toMatchObject({
          municipality: { equals: 'Casacoima', mode: 'insensitive' },
        });
        expect(res.locationTier).toBe('municipality');
      });

      it('sin servicios presenciales en la zona, ofrece solo los remotos', async () => {
        mockPrismaService.service.count = jest.fn().mockResolvedValue(0);
        mockPrismaService.service.findMany = jest.fn().mockResolvedValue([]);
        const res: any = await service.getCatalogServices({
          city: 'Nowhere',
          sort: 'newest',
        } as any);
        expect(res.locationTier).toBeNull();
        const where = mockPrismaService.service.findMany.mock.calls[0][0].where;
        expect(JSON.stringify(where.AND)).toContain('"has":"REMOTE"');
      });
    });

    describe('seguimiento de consultas y reseñas', () => {
      beforeEach(() => {
        Object.assign(mockNotificationsService, {
          notifyServiceInquiryUnanswered: jest
            .fn()
            .mockResolvedValue(undefined),
          notifyServiceInquiryExpired: jest.fn().mockResolvedValue(undefined),
          notifyReviewReminderFollowUp: jest.fn().mockResolvedValue(undefined),
        });
        mockPrismaService.serviceInquiry.updateMany.mockResolvedValue({
          count: 1,
        });
      });

      it('recuerda al prestador una sola vez y vence las consultas viejas', async () => {
        mockPrismaService.serviceInquiry.findMany
          .mockResolvedValueOnce([
            { id: 'i1', providerId: 'p1', service: { name: 'Diseño' } },
          ])
          .mockResolvedValueOnce([
            { id: 'i2', requesterId: 'c1', service: { name: 'Plomería' } },
          ]);
        const res = await service.handleStaleInquiries(new Date());
        expect(res).toEqual({ reminded: 1, expired: 1 });
        expect(
          mockNotificationsService.notifyServiceInquiryUnanswered
        ).toHaveBeenCalledWith('p1', 'Diseño', 'i1');
        expect(
          mockNotificationsService.notifyServiceInquiryExpired
        ).toHaveBeenCalledWith('c1', 'Plomería', 'i2');
        expect(
          mockPrismaService.serviceInquiry.updateMany.mock.calls[1][0].data
        ).toMatchObject({ status: 'CLOSED' });
      });

      it('no notifica si otra instancia ya reclamó la consulta', async () => {
        mockPrismaService.serviceInquiry.findMany
          .mockResolvedValueOnce([
            { id: 'i1', providerId: 'p1', service: { name: 'Diseño' } },
          ])
          .mockResolvedValueOnce([]);
        mockPrismaService.serviceInquiry.updateMany.mockResolvedValue({
          count: 0,
        });
        const res = await service.handleStaleInquiries(new Date());
        expect(res.reminded).toBe(0);
        expect(
          mockNotificationsService.notifyServiceInquiryUnanswered
        ).not.toHaveBeenCalled();
      });

      it('el segundo aviso de reseña omite a quien ya calificó', async () => {
        mockPrismaService.serviceRequest.findMany = jest
          .fn()
          .mockResolvedValue([
            {
              id: 'r1',
              requesterId: 'c1',
              providerId: 'p1',
              providerName: 'A',
            },
            {
              id: 'r2',
              requesterId: 'c2',
              providerId: 'p1',
              providerName: 'A',
            },
          ]);
        mockPrismaService.review.findMany.mockResolvedValue([
          { authorId: 'c1', targetId: 'p1' },
        ]);
        mockPrismaService.user.findMany = jest
          .fn()
          .mockResolvedValue([{ id: 'p1', username: 'ana' }]);
        mockPrismaService.serviceRequest.updateMany = jest
          .fn()
          .mockResolvedValue({ count: 1 });
        const res = await service.sendReviewFollowUps(new Date());
        expect(res.sent).toBe(1);
        expect(
          mockNotificationsService.notifyReviewReminderFollowUp
        ).toHaveBeenCalledTimes(1);
      });
    });

    describe('catálogo: calificación, filtros y orden', () => {
      it('la calificación excluye reseñas ocultas y sale de un agregado', async () => {
        mockPrismaService.service.findMany = jest
          .fn()
          .mockResolvedValue([{ id: 's1', user: { id: 'u1' } }]);
        mockPrismaService.service.count = jest.fn().mockResolvedValue(1);
        mockPrismaService.review.groupBy.mockResolvedValue([
          { targetId: 'u1', _avg: { rating: 4.5 }, _count: { _all: 8 } },
        ]);
        mockPrismaService.serviceRequest.groupBy.mockResolvedValue([
          { providerId: 'u1', _count: { _all: 12 } },
        ]);
        const res: any = await service.getCatalogServices({
          sort: 'newest',
        } as any);
        expect(mockPrismaService.review.groupBy.mock.calls[0][0].where).toEqual(
          {
            targetId: { in: ['u1'] },
            isHidden: false,
          }
        );
        expect(res.data[0].user).toMatchObject({
          rating: 4.5,
          reviewsCount: 8,
          completedCount: 12,
        });
      });

      it('relevancia pone primero al prestador probado, no al más nuevo', async () => {
        const now = Date.now();
        mockPrismaService.service.count = jest.fn().mockResolvedValue(2);
        mockPrismaService.service.findMany = jest
          .fn()
          .mockResolvedValueOnce([
            { id: 'nuevo', userId: 'u-new', createdAt: new Date(now) },
            {
              id: 'probado',
              userId: 'u-pro',
              createdAt: new Date(now - 200 * 86_400_000),
            },
          ])
          .mockResolvedValueOnce([
            { id: 'nuevo', user: { id: 'u-new' } },
            { id: 'probado', user: { id: 'u-pro' } },
          ]);
        mockPrismaService.review.groupBy.mockResolvedValue([
          { targetId: 'u-pro', _avg: { rating: 4.9 }, _count: { _all: 30 } },
        ]);
        mockPrismaService.serviceRequest.groupBy.mockResolvedValue([
          { providerId: 'u-pro', _count: { _all: 25 } },
        ]);
        const res: any = await service.getCatalogServices({} as any);
        expect(res.data.map((d: any) => d.id)).toEqual(['probado', 'nuevo']);
      });

      it('aplica precio mínimo, modalidad y búsqueda sin acentos', async () => {
        mockPrismaService.service.findMany = jest.fn().mockResolvedValue([]);
        mockPrismaService.service.count = jest.fn().mockResolvedValue(0);
        await service.getCatalogServices({
          priceMin: '10',
          priceMax: '50',
          modality: 'REMOTE',
          search: 'diseno',
          sort: 'newest',
        } as any);
        const where = mockPrismaService.service.findMany.mock.calls[0][0].where;
        expect(where.price).toEqual({ gte: 10, lte: 50 });
        const asText = JSON.stringify(where.AND);
        expect(asText).toContain('"hasSome":["REMOTE","ANY"]');
        expect(asText).toContain('diseño');
      });

      it('calificación mínima filtra por prestadores con ese promedio', async () => {
        mockPrismaService.service.findMany = jest.fn().mockResolvedValue([]);
        mockPrismaService.service.count = jest.fn().mockResolvedValue(0);
        mockPrismaService.review.groupBy.mockResolvedValueOnce([
          { targetId: 'u-good' },
        ]);
        await service.getCatalogServices({
          minRating: '4',
          sort: 'newest',
        } as any);
        expect(
          mockPrismaService.review.groupBy.mock.calls[0][0].having
        ).toEqual({
          rating: { _avg: { gte: 4 } },
        });
        const where = mockPrismaService.service.findMany.mock.calls[0][0].where;
        expect(JSON.stringify(where.AND)).toContain('u-good');
      });
    });

    it('crea consulta y oculta el teléfono al prestador', async () => {
      mockPrismaService.service.findUnique.mockResolvedValue({
        id: 'service-1',
        userId: 'provider-1',
        status: 'ACTIVE',
        modalities: ['REMOTE'],
        user: { isActive: true },
      });

      mockPrismaService.serviceInquiry.create.mockResolvedValueOnce({
        id: 'inquiry-1',
        providerId: 'provider-1',
        service: { name: 'Servicio real' },
      });

      const created = await service.createServiceInquiry(
        {
          serviceId: 'service-1',
          modality: 'REMOTE',
          clientPhone: '+584121234567',
          message: 'Quisiera consultar disponibilidad',
        } as any,
        'client-1'
      );

      expect(mockPrismaService.serviceInquiry.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            providerId: 'provider-1',
            requesterId: 'client-1',
            clientPhone: '+584121234567',
          }),
        })
      );
      expect(created.providerId).toBe('provider-1');
      expect(
        mockNotificationsService.notifyNewServiceInquiry
      ).toHaveBeenCalledWith('provider-1', 'Servicio real', 'inquiry-1');

      mockPrismaService.serviceInquiry.findMany.mockResolvedValue([
        {
          id: 'inquiry-1',
          providerId: 'provider-1',
          clientPhone: '+584121234567',
          address: 'Av. Principal, casa 12',
          city: 'Caracas',
        },
      ]);
      const providerView = await service.getMyServiceInquiries(
        'provider-1',
        'provider'
      );
      expect(providerView.data[0].clientPhone).toBeNull();
      expect(providerView.data[0].address).toBeNull();
      expect(providerView.data[0].city).toBe('Caracas');
      expect(providerView.data[0].contactHidden).toBe(true);
    });

    it('el prestador propietario puede responder la consulta', async () => {
      mockPrismaService.serviceInquiry.findUnique
        .mockResolvedValueOnce({
          id: 'inquiry-1',
          providerId: 'provider-1',
          status: 'OPEN',
        })
        .mockResolvedValueOnce({
          id: 'inquiry-1',
          requesterId: 'client-1',
          status: 'RESPONDED',
          service: { name: 'Servicio real' },
          clientPhone: '+584121234567',
          address: 'Calle privada 123',
        });

      const response = await service.respondToServiceInquiry(
        'inquiry-1',
        'provider-1',
        { response: 'Sí, tengo disponibilidad esta semana' }
      );

      expect(response?.clientPhone).toBeNull();
      expect(response?.address).toBeNull();
      expect(response?.contactHidden).toBe(true);
      expect(
        mockNotificationsService.notifyServiceInquiryResponded
      ).toHaveBeenCalledWith('client-1', 'Servicio real', 'inquiry-1');
      expect(mockPrismaService.serviceInquiry.updateMany).toHaveBeenCalledWith({
        where: { id: 'inquiry-1', providerId: 'provider-1', status: 'OPEN' },
        data: {
          providerResponse: 'Sí, tengo disponibilidad esta semana',
          status: 'RESPONDED',
        },
      });
    });

    it('permite al cliente cancelar y notifica al prestador una sola vez', async () => {
      mockPrismaService.serviceInquiry.findUnique.mockResolvedValue({
        id: 'inquiry-1',
        requesterId: 'client-1',
        providerId: 'provider-1',
        status: 'OPEN',
        service: { name: 'Servicio real' },
      });

      await expect(
        service.updateServiceInquiryStatus('inquiry-1', 'client-1', 'CANCEL')
      ).resolves.toEqual({
        id: 'inquiry-1',
        status: 'CANCELLED',
        alreadyApplied: false,
      });
      expect(mockPrismaService.serviceInquiry.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'inquiry-1',
          status: { in: ['OPEN', 'RESPONDED'] },
          requesterId: 'client-1',
        },
        data: { status: 'CANCELLED' },
      });
      expect(
        mockNotificationsService.notifyServiceInquiryClosed
      ).toHaveBeenCalledWith(
        'provider-1',
        'Servicio real',
        'inquiry-1',
        'CANCELLED',
        undefined
      );
    });

    it('impide al proveedor cancelar una consulta y permite cerrar solo a participantes', async () => {
      mockPrismaService.serviceInquiry.findUnique.mockResolvedValue({
        id: 'inquiry-1',
        requesterId: 'client-1',
        providerId: 'provider-1',
        status: 'RESPONDED',
        service: { name: 'Servicio real' },
      });

      await expect(
        service.updateServiceInquiryStatus('inquiry-1', 'provider-1', 'CANCEL')
      ).rejects.toThrow(ForbiddenException);
      expect(
        mockPrismaService.serviceInquiry.updateMany
      ).not.toHaveBeenCalled();

      await service.updateServiceInquiryStatus(
        'inquiry-1',
        'provider-1',
        'CLOSE'
      );
      expect(mockPrismaService.serviceInquiry.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'inquiry-1',
          status: { in: ['OPEN', 'RESPONDED'] },
          OR: [{ requesterId: 'provider-1' }, { providerId: 'provider-1' }],
        },
        data: { status: 'CLOSED' },
      });
      expect(
        mockNotificationsService.notifyServiceInquiryClosed
      ).toHaveBeenCalledWith(
        'client-1',
        'Servicio real',
        'inquiry-1',
        'CLOSED',
        undefined
      );
    });

    it('trata como idempotente una cancelación ya aplicada', async () => {
      mockPrismaService.serviceInquiry.findUnique.mockResolvedValue({
        id: 'inquiry-1',
        requesterId: 'client-1',
        providerId: 'provider-1',
        status: 'CANCELLED',
        service: { name: 'Servicio real' },
      });

      await expect(
        service.updateServiceInquiryStatus('inquiry-1', 'client-1', 'CANCEL')
      ).resolves.toEqual({
        id: 'inquiry-1',
        status: 'CANCELLED',
        alreadyApplied: true,
      });
      expect(
        mockPrismaService.serviceInquiry.updateMany
      ).not.toHaveBeenCalled();
      expect(
        mockNotificationsService.notifyServiceInquiryClosed
      ).not.toHaveBeenCalled();
    });

    it('resuelve una carrera como idempotente si otra petición ganó la transición', async () => {
      mockPrismaService.serviceInquiry.findUnique
        .mockResolvedValueOnce({
          id: 'inquiry-1',
          requesterId: 'client-1',
          providerId: 'provider-1',
          status: 'OPEN',
          service: { name: 'Servicio real' },
        })
        .mockResolvedValueOnce({ id: 'inquiry-1', status: 'CANCELLED' });
      mockPrismaService.serviceInquiry.updateMany.mockResolvedValueOnce({
        count: 0,
      });

      await expect(
        service.updateServiceInquiryStatus('inquiry-1', 'client-1', 'CANCEL')
      ).resolves.toEqual({
        id: 'inquiry-1',
        status: 'CANCELLED',
        alreadyApplied: true,
      });
      expect(
        mockNotificationsService.notifyServiceInquiryClosed
      ).not.toHaveBeenCalled();
    });

    it('convierte una colisión del índice único en conflicto de dominio', async () => {
      mockPrismaService.service.findUnique.mockResolvedValue({
        id: 'service-1',
        userId: 'provider-1',
        status: 'ACTIVE',
        modalities: ['REMOTE'],
        user: { isActive: true },
      });
      mockPrismaService.serviceInquiry.create.mockRejectedValue({
        code: 'P2002',
      });

      await expect(
        service.createServiceInquiry(
          { serviceId: 'service-1', modality: 'REMOTE' } as any,
          'client-1'
        )
      ).rejects.toThrow(ConflictException);
    });

    it('rechaza paginación inválida sin consultar Prisma', async () => {
      await expect(
        service.getMyServiceInquiries('client-1', 'client', Number.NaN, 20)
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.getMyServiceInquiries('client-1', 'client', 1, 101)
      ).rejects.toThrow(BadRequestException);
      expect(mockPrismaService.serviceInquiry.findMany).not.toHaveBeenCalled();
    });

    it('impide que otro usuario responda una consulta ajena', async () => {
      mockPrismaService.serviceInquiry.findUnique.mockResolvedValue({
        id: 'inquiry-1',
        providerId: 'provider-1',
        status: 'OPEN',
      });

      await expect(
        service.respondToServiceInquiry('inquiry-1', 'attacker-1', {
          response: 'Respuesta no autorizada',
        })
      ).rejects.toThrow(ForbiddenException);
      expect(
        mockPrismaService.serviceInquiry.updateMany
      ).not.toHaveBeenCalled();
    });

    it('rechaza consultas propias y modalidades no disponibles', async () => {
      mockPrismaService.service.findUnique.mockResolvedValue({
        id: 'service-1',
        userId: 'provider-1',
        status: 'ACTIVE',
        modalities: ['REMOTE'],
        user: { isActive: true },
      });

      await expect(
        service.createServiceInquiry(
          { serviceId: 'service-1' } as any,
          'provider-1'
        )
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.createServiceInquiry(
          { serviceId: 'service-1', modality: 'IN_PERSON' } as any,
          'client-1'
        )
      ).rejects.toThrow(BadRequestException);
      expect(mockPrismaService.serviceInquiry.create).not.toHaveBeenCalled();
    });

    it('contratación usa proveedor, cliente y precio canónicos', async () => {
      mockPrismaService.service.findUnique.mockResolvedValue({
        id: 'service-1',
        userId: 'provider-real',
        status: 'ACTIVE',
        name: 'Servicio real',
        price: 125,
        priceUnit: 'USD',
        modalities: ['REMOTE'],
        user: { firstName: 'Proveedor', lastName: 'Real', isActive: true },
      });
      mockPrismaService.user.findUnique.mockResolvedValue({
        firstName: 'Cliente',
        lastName: 'Autenticado',
        email: 'cliente@example.com',
      });
      mockPrismaService.serviceRequest.create.mockImplementation(
        ({ data }: any) => Promise.resolve(data)
      );

      await service.createServiceRequest(
        {
          serviceId: 'service-1',
          providerId: 'provider-falso',
          providerName: 'Proveedor falso',
          serviceName: 'Servicio falso',
          price: 0.01,
          priceUnit: 'VES',
          modality: 'REMOTE',
          preferredDate: '2026-12-01',
          clientName: 'Cliente falso',
          clientPhone: '+584121234567',
          clientEmail: 'falso@example.com',
        } as any,
        'client-1'
      );

      const call = mockPrismaService.serviceRequest.create.mock.calls[0][0];
      expect(call.data.providerId).toBe('provider-real');
      expect(call.data.providerName).toBe('Proveedor Real');
      expect(call.data.serviceName).toBe('Servicio real');
      expect(Number(call.data.price)).toBe(125);
      expect(call.data.priceUnit).toBe('USD');
      expect(call.data.clientName).toBe('Cliente Autenticado');
      expect(call.data.clientEmail).toBe('cliente@example.com');
    });
  });

  describe('updateServiceRequest', () => {
    describe('precio: el prestador no lo cambia a voluntad', () => {
      const edit = (price: number) =>
        service.updateServiceRequest('req-1', 'provider-1', { price });
      const request = (overrides: Partial<any> = {}) =>
        baseRequest({
          price: 100,
          escrowStatus: 'NONE',
          priceQuotedAt: null,
          ...overrides,
        });

      it('antes de aceptar cotiza libremente y queda en el historial', async () => {
        mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
          request({ status: 'SEEN' })
        );
        await edit(80);
        const data =
          mockPrismaService.serviceRequest.update.mock.calls[0][0].data;
        expect(data.price).toBe(80);
        expect(data.priceQuotedAt).toBeUndefined();
        expect(
          mockPrismaService.serviceRequestPriceHistory.create
        ).toHaveBeenCalledWith({
          data: expect.objectContaining({
            serviceRequestId: 'req-1',
            previousPrice: 100,
            newPrice: 80,
            changedBy: 'provider-1',
          }),
        });
      });

      it('aceptada, fija el precio acordado una vez y se marca', async () => {
        mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
          request({ status: 'CONTACTED' })
        );
        await edit(120);
        expect(
          mockPrismaService.serviceRequest.update.mock.calls[0][0].data
            .priceQuotedAt
        ).toEqual(expect.any(Date));
      });

      it('aceptar y cotizar en la misma llamada también la marca', async () => {
        mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
          request({ status: 'SEEN' })
        );
        await service.updateServiceRequest('req-1', 'provider-1', {
          status: 'CONTACTED',
          price: 90,
        });
        expect(
          mockPrismaService.serviceRequest.update.mock.calls[0][0].data
            .priceQuotedAt
        ).toEqual(expect.any(Date));
      });

      it.each(['CONTACTED', 'IN_PROGRESS', 'COMPLETION_PENDING', 'CLOSED'])(
        'ya acordado (%s) no se puede cambiar: ni bajarlo ni subirlo',
        async (status) => {
          mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
            request({
              status,
              priceQuotedAt: new Date(),
            })
          );
          await expect(edit(0.01)).rejects.toThrow('ya quedó acordado');
          await expect(edit(500)).rejects.toThrow(ForbiddenException);
          expect(
            mockPrismaService.serviceRequest.update
          ).not.toHaveBeenCalled();
          expect(
            mockPrismaService.serviceRequestPriceHistory.create
          ).not.toHaveBeenCalled();
        }
      );

      it('una solicitud avanzada sin marca (IN_PROGRESS) tampoco se puede tocar', async () => {
        mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
          request({ status: 'IN_PROGRESS' })
        );
        await expect(edit(1)).rejects.toThrow(ForbiddenException);
      });

      it('reenviar el mismo precio al editar solo la nota no es un cambio', async () => {
        mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
          request({
            status: 'IN_PROGRESS',
            priceQuotedAt: new Date(),
            price: 100,
          })
        );
        await service.updateServiceRequest('req-1', 'provider-1', {
          price: 100,
          providerNotes: 'Llevar herramientas',
        });
        const data =
          mockPrismaService.serviceRequest.update.mock.calls[0][0].data;
        expect(data.providerNotes).toBe('Llevar herramientas');
        expect(data.price).toBe(100);
        expect(
          mockPrismaService.serviceRequestPriceHistory.create
        ).not.toHaveBeenCalled();
      });

      it('con garantía retenida solo cambia por propuesta del cliente', async () => {
        mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
          request({ status: 'SEEN', escrowStatus: 'HELD' })
        );
        await expect(edit(50)).rejects.toThrow('garantía retenida');
      });

      it('nunca queda en cero', async () => {
        mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
          request({ status: 'SEEN' })
        );
        await expect(edit(0)).rejects.toThrow('mayor a cero');
        await expect(edit(-5)).rejects.toThrow('mayor a cero');
      });
    });

    it('rejects the provider closing directly from PENDING (fee leak closed)', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'PENDING' })
      );

      await expect(
        service.updateServiceRequest('req-1', 'provider-1', {
          status: 'CLOSED',
        })
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.updateServiceRequest('req-1', 'provider-1', {
          status: 'CLOSED',
        })
      ).rejects.toThrow(
        'Solo el cliente puede confirmar la finalización de una solicitud'
      );
    });

    it('rejects the provider closing directly from SEEN', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'SEEN' })
      );

      await expect(
        service.updateServiceRequest('req-1', 'provider-1', {
          status: 'CLOSED',
        })
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects the provider closing directly from CONTACTED', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED' })
      );

      await expect(
        service.updateServiceRequest('req-1', 'provider-1', {
          status: 'CLOSED',
        })
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows the provider to reject from PENDING and records history + notifies the client', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'PENDING' })
      );

      await service.updateServiceRequest('req-1', 'provider-1', {
        status: 'REJECTED',
      });

      expect(
        mockPrismaService.serviceRequestStatusHistory.create
      ).toHaveBeenCalledWith({
        data: {
          serviceRequestId: 'req-1',
          previousStatus: 'PENDING',
          newStatus: 'REJECTED',
          changedBy: 'provider-1',
        },
      });
      expect(
        mockNotificationsService.notifyServiceRequestRejected
      ).toHaveBeenCalledWith(
        'client-1',
        'Proveedor Uno',
        'Servicio Uno',
        undefined
      );
    });

    it('con créditos de uso, el PATCH no acepta (CONTACTED): hay que aceptar el cargo aparte', async () => {
      mockLeadFees.isEnabled.mockReturnValue(true);
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'SEEN' })
      );

      await expect(
        service.updateServiceRequest('req-1', 'provider-1', {
          status: 'CONTACTED',
        })
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(mockPrismaService.serviceRequest.update).not.toHaveBeenCalled();
    });

    it('allows the provider to reject from SEEN', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'SEEN' })
      );

      await expect(
        service.updateServiceRequest('req-1', 'provider-1', {
          status: 'REJECTED',
        })
      ).resolves.toBeDefined();
    });

    it('does not allow REJECTED from CONTACTED (not an early-stage exit anymore)', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED' })
      );

      await expect(
        service.updateServiceRequest('req-1', 'provider-1', {
          status: 'REJECTED',
        })
      ).rejects.toThrow(ForbiddenException);
    });

    it('still blocks the provider from cancelling on behalf of the client', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'PENDING' })
      );

      await expect(
        service.updateServiceRequest('req-1', 'provider-1', {
          status: 'CANCELLED',
        })
      ).rejects.toThrow('Solo el cliente puede cancelar una solicitud');
    });

    it('records status history on a valid transition (SEEN)', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'PENDING' })
      );

      await service.updateServiceRequest('req-1', 'provider-1', {
        status: 'SEEN',
      });

      expect(
        mockPrismaService.serviceRequestStatusHistory.create
      ).toHaveBeenCalledWith({
        data: {
          serviceRequestId: 'req-1',
          previousStatus: 'PENDING',
          newStatus: 'SEEN',
          changedBy: 'provider-1',
        },
      });
      expect(
        mockNotificationsService.notifyServiceRequestStatusChanged
      ).toHaveBeenCalledWith(
        'client-1',
        'Proveedor Uno',
        'Servicio Uno',
        'SEEN',
        undefined
      );
    });

    it('permite avanzar por estados operativos y conserva el motivo en el historial', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED' })
      );

      await service.updateServiceRequest('req-1', 'provider-1', {
        status: 'IN_PROGRESS',
        statusReason: 'El cliente confirmó el acceso al domicilio',
      });

      expect(
        mockPrismaService.serviceRequestStatusHistory.create
      ).toHaveBeenCalledWith({
        data: expect.objectContaining({
          serviceRequestId: 'req-1',
          previousStatus: 'CONTACTED',
          newStatus: 'IN_PROGRESS',
          changedBy: 'provider-1',
          reason: 'El cliente confirmó el acceso al domicilio',
        }),
      });
    });

    it('guarda el historial de cambios de ETA y notifica al cliente', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({
          status: 'CONTACTED',
          estimatedStartAt: null,
          estimatedCompletionAt: null,
        })
      );

      await service.updateServiceRequest('req-1', 'provider-1', {
        estimatedStartAt: '2026-11-20T13:00:00.000Z',
        estimatedCompletionAt: '2026-11-20T15:00:00.000Z',
        etaReason: 'Disponibilidad confirmada',
      });

      expect(
        mockPrismaService.serviceRequestEtaHistory.create
      ).toHaveBeenCalledWith({
        data: expect.objectContaining({
          serviceRequestId: 'req-1',
          reason: 'Disponibilidad confirmada',
          changedBy: 'provider-1',
        }),
      });
      expect(
        mockNotificationsService.notifyServiceRequestEtaChanged
      ).toHaveBeenCalledWith(
        'client-1',
        'Proveedor Uno',
        'Servicio Uno',
        expect.any(Date),
        expect.any(Date)
      );
    });

    it('rejects any change once the request is terminal (REJECTED)', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'REJECTED' })
      );

      await expect(
        service.updateServiceRequest('req-1', 'provider-1', {
          status: 'CONTACTED',
        })
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('confirmServiceRequestCompletion', () => {
    it('si otro cierre ya tomó la solicitud, no cobra ni libera de nuevo', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({
          status: 'CONTACTED',
          providerCompletedAt: new Date(),
          escrowStatus: 'HELD',
          escrowAmount: 50,
        })
      );
      // 1.ª escritura: la declaración del cliente; 2.ª: la toma del cierre,
      // que otro cierre ya ganó.
      mockPrismaService.serviceRequest.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 0 });

      await expect(
        service.confirmServiceRequestCompletion('req-1', 'client-1')
      ).rejects.toThrow(ConflictException);
      expect(mockEscrowService.release).not.toHaveBeenCalled();
      expect(mockPlatformFeesService.chargeProviderFee).not.toHaveBeenCalled();
    });

    it('si liberar la garantía falla, la solicitud vuelve a su estado anterior', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({
          status: 'CONTACTED',
          providerCompletedAt: new Date(),
          escrowStatus: 'HELD',
          escrowAmount: 50,
        })
      );
      (mockEscrowService.release as jest.Mock).mockRejectedValueOnce(
        new Error('wallet caído')
      );

      await expect(
        service.confirmServiceRequestCompletion('req-1', 'client-1')
      ).rejects.toThrow('wallet caído');
      expect(
        mockPrismaService.serviceRequest.updateMany
      ).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { id: 'req-1', status: 'CLOSED' },
          data: expect.objectContaining({ status: 'CONTACTED' }),
        })
      );
    });

    it('closes only after the provider has also declared completion', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED', providerCompletedAt: new Date() })
      );

      const result = await service.confirmServiceRequestCompletion(
        'req-1',
        'client-1'
      );

      expect(result.status).toBe('CLOSED');
      expect(
        mockPrismaService.serviceRequestStatusHistory.create
      ).toHaveBeenCalledWith({
        data: {
          serviceRequestId: 'req-1',
          previousStatus: 'CONTACTED',
          newStatus: 'CLOSED',
          changedBy: 'client-1',
        },
      });
    });

    it('registra al proveedor la comisión que pagó el cliente (sin garantía, va al estado de cuenta)', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({
          status: 'CONTACTED',
          providerCompletedAt: new Date(),
          price: 55,
          platformFeePayer: 'CLIENT',
          platformFeeAmount: 5,
          escrowStatus: 'NONE',
        })
      );

      await service.confirmServiceRequestCompletion('req-1', 'client-1');

      expect(mockPlatformFeesService.chargeProviderFee).toHaveBeenCalledWith(
        'SERVICE_REQUEST',
        'provider-1',
        5,
        'FEE-SVC-req-1',
        { serviceRequestId: 'req-1', payer: 'CLIENT' },
        { collected: false }
      );
      expect(mockEscrowService.release).not.toHaveBeenCalled();
    });

    it('con créditos de uso y aceptación previa, la comisión se paga en créditos y no va al estado de cuenta', async () => {
      mockLeadFees.chargeSuccessFeeInCredits.mockResolvedValue(true);
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({
          status: 'CONTACTED',
          providerCompletedAt: new Date(),
          price: 55,
          platformFeePayer: 'CLIENT',
          platformFeeAmount: 5,
          escrowStatus: 'NONE',
        })
      );

      await service.confirmServiceRequestCompletion('req-1', 'client-1');

      expect(mockLeadFees.chargeSuccessFeeInCredits).toHaveBeenCalledWith({
        serviceRequestId: 'req-1',
        providerId: 'provider-1',
        feeAmount: 5,
        metadata: { serviceRequestId: 'req-1', payer: 'CLIENT' },
      });
      expect(mockPlatformFeesService.chargeProviderFee).not.toHaveBeenCalled();
    });

    it('sin créditos suficientes al cerrar, la comisión cae al estado de cuenta', async () => {
      mockLeadFees.chargeSuccessFeeInCredits.mockResolvedValue(false);
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({
          status: 'CONTACTED',
          providerCompletedAt: new Date(),
          price: 55,
          platformFeePayer: 'CLIENT',
          platformFeeAmount: 5,
          escrowStatus: 'NONE',
        })
      );

      await service.confirmServiceRequestCompletion('req-1', 'client-1');

      expect(mockPlatformFeesService.chargeProviderFee).toHaveBeenCalledWith(
        'SERVICE_REQUEST',
        'provider-1',
        5,
        'FEE-SVC-req-1',
        { serviceRequestId: 'req-1', payer: 'CLIENT' },
        { collected: false }
      );
    });

    it('con garantía retenida no intenta cobrar en créditos (se descuenta de lo liberado)', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({
          status: 'CONTACTED',
          providerCompletedAt: new Date(),
          price: 55,
          platformFeePayer: 'CLIENT',
          platformFeeAmount: 5,
          escrowStatus: 'HELD',
          escrowAmount: 55,
        })
      );

      await service.confirmServiceRequestCompletion('req-1', 'client-1');

      expect(mockLeadFees.chargeSuccessFeeInCredits).not.toHaveBeenCalled();
    });

    it('con garantía, descuenta de lo liberado la comisión que pagó el cliente', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({
          status: 'CONTACTED',
          providerCompletedAt: new Date(),
          price: 55,
          platformFeePayer: 'CLIENT',
          platformFeeAmount: 5,
          escrowStatus: 'HELD',
          escrowAmount: 55,
        })
      );

      await service.confirmServiceRequestCompletion('req-1', 'client-1');

      expect(mockPlatformFeesService.chargeProviderFee).toHaveBeenCalledWith(
        'SERVICE_REQUEST',
        'provider-1',
        5,
        'FEE-SVC-req-1',
        { serviceRequestId: 'req-1', payer: 'CLIENT' },
        { collected: true }
      );
      const released = (mockEscrowService.release as jest.Mock).mock
        .calls[0][0];
      expect(Number(released.amount)).toBe(50);
    });

    it('rejects confirmation when the request is not CONTACTED', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'PENDING' })
      );

      await expect(
        service.confirmServiceRequestCompletion('req-1', 'client-1')
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects confirmation from someone other than the requester', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED', providerCompletedAt: new Date() })
      );

      await expect(
        service.confirmServiceRequestCompletion('req-1', 'someone-else')
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('confirmación bilateral de finalización', () => {
    it('el cliente puede confirmar primero sin cerrar ni cobrar hasta que el prestador confirme', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'IN_PROGRESS' })
      );

      const result = await service.confirmServiceRequestCompletion(
        'req-1',
        'client-1'
      );

      expect(result.status).toBe('COMPLETION_PENDING');
      expect(result.requesterCompletedAt).toBeInstanceOf(Date);
      expect(mockPlatformFeesService.chargeProviderFee).not.toHaveBeenCalled();
      expect(mockEscrowService.release).not.toHaveBeenCalled();
    });

    it('el prestador puede confirmar después de que el cliente confirmó primero', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({
          status: 'COMPLETION_PENDING',
          requesterCompletedAt: new Date(),
          escrowStatus: 'NONE',
        })
      );

      const result = await service.markServiceRequestDone(
        'req-1',
        'provider-1'
      );

      expect(result.status).toBe('CLOSED');
      expect(
        mockPrismaService.serviceRequestStatusHistory.create
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            newStatus: 'CLOSED',
            changedBy: 'provider-1',
          }),
        })
      );
    });
  });
  describe('cierre bilateral: concurrencia e idempotencia', () => {
    const declarationCalls = () =>
      mockPrismaService.serviceRequest.updateMany.mock.calls.filter(
        ([a]: any[]) => a.data?.status === 'COMPLETION_PENDING'
      );

    it('la declaración es compare-and-set: solo escribe si esa parte aún no declaró y el estado no cambió', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'IN_PROGRESS', escrowStatus: 'NONE' })
      );
      await service.confirmServiceRequestCompletion('req-1', 'client-1');
      const [call] = declarationCalls();
      expect(call[0].where).toEqual({
        id: 'req-1',
        status: 'IN_PROGRESS',
        escrowStatus: 'NONE',
        requesterCompletedAt: null,
      });
    });

    it('el cambio de estado y su historial van en una sola transacción', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'IN_PROGRESS', escrowStatus: 'NONE' })
      );
      await service.markServiceRequestDone('req-1', 'provider-1');
      expect(mockPrismaService.$transaction).toHaveBeenCalled();
      expect(
        mockPrismaService.serviceRequestStatusHistory.create
      ).toHaveBeenCalledWith({
        data: expect.objectContaining({
          previousStatus: 'IN_PROGRESS',
          newStatus: 'COMPLETION_PENDING',
          changedBy: 'provider-1',
        }),
      });
    });

    it('si la fila cambió justo antes (la otra parte declaró), relee y reintenta sin pisarla', async () => {
      mockPrismaService.serviceRequest.findUnique
        .mockResolvedValueOnce(
          baseRequest({ status: 'IN_PROGRESS', escrowStatus: 'NONE' })
        ) // pre-chequeo
        .mockResolvedValueOnce(
          baseRequest({ status: 'IN_PROGRESS', escrowStatus: 'NONE' })
        ) // 1.er intento: pierde la carrera
        .mockResolvedValue(
          baseRequest({
            status: 'COMPLETION_PENDING',
            escrowStatus: 'NONE',
            providerCompletedAt: new Date(),
          })
        );
      mockPrismaService.serviceRequest.updateMany
        .mockResolvedValueOnce({ count: 0 }) // CAS perdido
        .mockResolvedValue({ count: 1 });

      const res = await service.confirmServiceRequestCompletion(
        'req-1',
        'client-1'
      );

      // 2.º intento parte del estado nuevo (COMPLETION_PENDING) y ve la
      // declaración del prestador: converge a un único cierre.
      const calls = declarationCalls();
      expect(calls[1][0].where.status).toBe('COMPLETION_PENDING');
      expect(res.status).toBe('CLOSED');
      expect(
        mockPrismaService.serviceRequestStatusHistory.create
      ).toHaveBeenCalledTimes(1); // solo el CLOSED: sin historial doble
    });

    it('repetir la misma declaración no escribe ni notifica otra vez', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({
          status: 'COMPLETION_PENDING',
          requesterCompletedAt: new Date(),
          escrowStatus: 'NONE',
        })
      );
      await service.confirmServiceRequestCompletion('req-1', 'client-1');
      expect(declarationCalls()).toHaveLength(0);
      expect(
        mockNotificationsService.notifyServiceRequestRequesterCompleted
      ).not.toHaveBeenCalled();
    });

    it('si pierde la carrera todas las veces, avisa en vez de simular éxito', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'IN_PROGRESS', escrowStatus: 'NONE' })
      );
      mockPrismaService.serviceRequest.updateMany.mockResolvedValue({
        count: 0,
      });
      await expect(
        service.confirmServiceRequestCompletion('req-1', 'client-1')
      ).rejects.toThrow(ConflictException);
    });

    it('no declara si se abrió una disputa entre la lectura y la escritura', async () => {
      mockPrismaService.serviceRequest.findUnique
        .mockResolvedValueOnce(
          baseRequest({ status: 'IN_PROGRESS', escrowStatus: 'HELD' })
        )
        .mockResolvedValue(
          baseRequest({ status: 'IN_PROGRESS', escrowStatus: 'DISPUTED' })
        );
      await expect(
        service.confirmServiceRequestCompletion('req-1', 'client-1')
      ).rejects.toThrow(ConflictException);
      expect(mockEscrowService.release).not.toHaveBeenCalled();
    });

    describe('finalizar', () => {
      const held = () =>
        baseRequest({
          status: 'COMPLETION_PENDING',
          providerCompletedAt: new Date(),
          requesterCompletedAt: new Date(),
          escrowStatus: 'HELD',
          escrowAmount: 50,
        });

      it('el cierre automático no cierra una solicitud en disputa', async () => {
        mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
          baseRequest({
            status: 'COMPLETION_PENDING',
            providerCompletedAt: new Date(),
            requesterCompletedAt: new Date(),
            escrowStatus: 'DISPUTED',
            escrowAmount: 50,
          })
        );
        await expect(
          service.confirmServiceRequestCompletion('req-1', null, {
            auto: true,
          })
        ).rejects.toThrow(ConflictException);
        expect(mockEscrowService.release).not.toHaveBeenCalled();
      });

      it('el cierre y su historial se escriben juntos, en una transacción', async () => {
        mockPrismaService.serviceRequest.findUnique.mockResolvedValue(held());
        await service.confirmServiceRequestCompletion('req-1', 'client-1', {});
        expect(mockPrismaService.$transaction).toHaveBeenCalled();
        expect(mockPrismaService.serviceRequest.update).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              status: 'CLOSED',
              escrowStatus: 'RELEASED',
            }),
          })
        );
      });

      it('si falla el cierre final tras liberar, vuelve al estado anterior y no queda como cerrada', async () => {
        mockPrismaService.serviceRequest.findUnique.mockResolvedValue(held());
        mockPrismaService.serviceRequest.update.mockRejectedValueOnce(
          new Error('base caída')
        );
        await expect(
          service.confirmServiceRequestCompletion('req-1', 'client-1')
        ).rejects.toThrow('base caída');
        expect(
          mockPrismaService.serviceRequest.updateMany
        ).toHaveBeenLastCalledWith(
          expect.objectContaining({
            where: { id: 'req-1', status: 'CLOSED' },
            data: expect.objectContaining({ status: 'COMPLETION_PENDING' }),
          })
        );
        expect(
          mockPrismaService.serviceRequestStatusHistory.create
        ).not.toHaveBeenCalled();
      });

      it('el reintento tras ese fallo no libera dos veces la garantía', async () => {
        mockPrismaService.serviceRequest.findUnique.mockResolvedValue(held());
        (mockEscrowService.getByEntity as jest.Mock).mockResolvedValue({
          status: 'RELEASED',
        });
        const res = await service.confirmServiceRequestCompletion(
          'req-1',
          'client-1'
        );
        expect(res.status).toBe('CLOSED');
        expect(mockEscrowService.release).not.toHaveBeenCalled();
      });

      it('la comisión se registra siempre con la misma referencia (idempotente al reintentar)', async () => {
        mockPrismaService.serviceRequest.findUnique.mockResolvedValue({
          ...held(),
          escrowStatus: 'NONE',
          escrowAmount: null,
          price: 55,
          platformFeePayer: 'CLIENT',
          platformFeeAmount: 5,
        });
        await service.confirmServiceRequestCompletion('req-1', 'client-1');
        await service.confirmServiceRequestCompletion('req-1', 'client-1');
        const refs = (
          mockPlatformFeesService.chargeProviderFee as jest.Mock
        ).mock.calls.map((c) => c[3]);
        expect(new Set(refs)).toEqual(new Set(['FEE-SVC-req-1']));
      });

      it('manual y cron a la vez: solo uno toma el cierre y mueve dinero', async () => {
        mockPrismaService.serviceRequest.findUnique.mockResolvedValue(held());
        // El cliente ya declaró y el prestador también: el cierre manual gana
        // la toma, el cron la pierde.
        mockPrismaService.serviceRequest.updateMany
          .mockResolvedValueOnce({ count: 1 }) // manual: toma el cierre
          .mockResolvedValueOnce({ count: 0 }); // cron: ya tomada
        const manual = await service.confirmServiceRequestCompletion(
          'req-1',
          'client-1'
        );
        await expect(
          service.confirmServiceRequestCompletion('req-1', null, {
            auto: true,
          })
        ).rejects.toThrow(ConflictException);
        expect(manual.status).toBe('CLOSED');
        expect(mockEscrowService.release).toHaveBeenCalledTimes(1);
      });
    });

    describe('recoverStuckClosures', () => {
      const stuck = () =>
        baseRequest({
          status: 'CLOSED',
          escrowStatus: 'HELD',
          escrowAmount: 50,
          price: 50,
          statusUpdatedAt: new Date(Date.now() - 60 * 60 * 1000),
        });

      it('termina de liberar una garantía que quedó retenida en una solicitud ya cerrada', async () => {
        mockPrismaService.serviceRequest.findMany.mockResolvedValue([stuck()]);
        mockPrismaService.serviceRequestStatusHistory.findFirst = jest
          .fn()
          .mockResolvedValue(null);
        const res = await service.recoverStuckClosures();
        expect(res).toEqual({ checked: 1, recovered: 1 });
        expect(mockEscrowService.release).toHaveBeenCalledTimes(1);
        expect(
          mockPrismaService.serviceRequest.updateMany
        ).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: 'req-1', status: 'CLOSED', escrowStatus: 'HELD' },
            data: expect.objectContaining({ escrowStatus: 'RELEASED' }),
          })
        );
      });

      it('solo mira las cerradas hace más de 10 minutos (no pisa un cierre en curso)', async () => {
        mockPrismaService.serviceRequest.findMany.mockResolvedValue([]);
        const now = new Date('2026-12-27T12:00:00Z');
        await service.recoverStuckClosures(now);
        const where =
          mockPrismaService.serviceRequest.findMany.mock.calls.at(-1)[0].where;
        expect(where).toMatchObject({ status: 'CLOSED', escrowStatus: 'HELD' });
        expect(where.statusUpdatedAt.lte).toEqual(
          new Date('2026-12-27T11:50:00Z')
        );
      });

      it('si la garantía ya estaba liberada, solo corrige el registro (no libera de nuevo)', async () => {
        mockPrismaService.serviceRequest.findMany.mockResolvedValue([stuck()]);
        mockPrismaService.serviceRequestStatusHistory.findFirst = jest
          .fn()
          .mockResolvedValue({ id: 'h1' });
        (mockEscrowService.getByEntity as jest.Mock).mockResolvedValue({
          status: 'RELEASED',
        });
        await service.recoverStuckClosures();
        expect(mockEscrowService.release).not.toHaveBeenCalled();
        expect(
          mockPrismaService.serviceRequestStatusHistory.create
        ).not.toHaveBeenCalled();
      });

      it('si falla uno, sigue con los demás y no dice que se recuperó', async () => {
        mockPrismaService.serviceRequest.findMany.mockResolvedValue([
          stuck(),
          { ...stuck(), id: 'req-2' },
        ]);
        mockPrismaService.serviceRequestStatusHistory.findFirst = jest
          .fn()
          .mockResolvedValue({ id: 'h1' });
        (mockEscrowService.release as jest.Mock).mockRejectedValueOnce(
          new Error('wallet caído')
        );
        const res = await service.recoverStuckClosures();
        expect(res).toEqual({ checked: 2, recovered: 1 });
      });
    });
  });

  describe('cancelServiceRequest', () => {
    it('records status history when the client cancels', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'PENDING' })
      );

      await service.cancelServiceRequest('req-1', 'client-1');

      expect(
        mockPrismaService.serviceRequestStatusHistory.create
      ).toHaveBeenCalledWith({
        data: {
          serviceRequestId: 'req-1',
          previousStatus: 'PENDING',
          newStatus: 'CANCELLED',
          changedBy: 'client-1',
        },
      });
      expect(
        mockNotificationsService.notifyServiceRequestCancelled
      ).toHaveBeenCalled();
    });

    it('si otra cancelación ya tomó la solicitud, no reembolsa de nuevo', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({
          status: 'PENDING',
          escrowStatus: 'HELD',
          escrowAmount: 50,
        })
      );
      mockPrismaService.serviceRequest.updateMany.mockResolvedValueOnce({
        count: 0,
      });

      await expect(
        service.cancelServiceRequest('req-1', 'client-1')
      ).rejects.toThrow(ConflictException);
      expect(mockEscrowService.refund).not.toHaveBeenCalled();
    });

    it('si el reembolso falla, devuelve la solicitud a su estado anterior', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({
          status: 'PENDING',
          escrowStatus: 'HELD',
          escrowAmount: 50,
        })
      );
      (mockEscrowService.refund as jest.Mock).mockRejectedValueOnce(
        new Error('wallet caído')
      );

      await expect(
        service.cancelServiceRequest('req-1', 'client-1')
      ).rejects.toThrow('wallet caído');
      expect(
        mockPrismaService.serviceRequest.updateMany
      ).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { id: 'req-1', status: 'CANCELLED' },
          data: expect.objectContaining({ status: 'PENDING' }),
        })
      );
    });
  });

  describe('cancelación de común acuerdo y vencimiento', () => {
    it('el proveedor cancela una solicitud aceptada sin garantía y avisa al cliente', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED', escrowStatus: 'NONE' })
      );
      await service.cancelServiceRequest('req-1', 'provider-1');
      expect(
        mockNotificationsService.notifyServiceRequestCancelledByProvider
      ).toHaveBeenCalledWith(
        'client-1',
        'Proveedor Uno',
        'Servicio Uno',
        undefined
      );
      expect(
        mockNotificationsService.notifyServiceRequestCancelled
      ).not.toHaveBeenCalled();
    });

    it('el cliente también puede salirse de una solicitud aceptada sin garantía', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'PAUSED', escrowStatus: 'NONE' })
      );
      await expect(
        service.cancelServiceRequest('req-1', 'client-1')
      ).resolves.toBeDefined();
    });

    it('con garantía retenida no se cancela por esta vía (va por disputa)', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED', escrowStatus: 'HELD' })
      );
      await expect(
        service.cancelServiceRequest('req-1', 'client-1')
      ).rejects.toThrow(ForbiddenException);
      expect(mockEscrowService.refund).not.toHaveBeenCalled();
    });

    it('el proveedor no puede cancelar mientras la solicitud está pendiente (rechaza)', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'PENDING', escrowStatus: 'NONE' })
      );
      await expect(
        service.cancelServiceRequest('req-1', 'provider-1')
      ).rejects.toThrow(ForbiddenException);
    });

    it('un tercero no cancela', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED', escrowStatus: 'NONE' })
      );
      await expect(
        service.cancelServiceRequest('req-1', 'otro')
      ).rejects.toThrow(ForbiddenException);
    });

    it('vence las solicitudes sin avances, solo sin garantía, y avisa a ambos', async () => {
      mockPrismaService.serviceRequest.findMany
        .mockResolvedValueOnce([
          {
            id: 'a',
            status: 'PENDING',
            providerId: 'p',
            requesterId: 'c',
            serviceName: 'S',
          },
        ])
        .mockResolvedValueOnce([]);
      const res = await service.expireInactiveRequests();
      expect(res).toEqual({ expired: 1 });
      const where =
        mockPrismaService.serviceRequest.findMany.mock.calls[0][0].where;
      expect(where.escrowStatus).toBe('NONE');
      expect(where.providerCompletedAt).toBeNull();
      expect(mockPrismaService.serviceRequest.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'a', status: 'PENDING', escrowStatus: 'NONE' },
          data: expect.objectContaining({ status: 'CANCELLED' }),
        })
      );
      expect(
        mockNotificationsService.notifyServiceRequestExpired
      ).toHaveBeenCalledWith('p', 'c', 'S', 14);
    });

    it('no vence nada si otro proceso ya movió la solicitud', async () => {
      mockPrismaService.serviceRequest.findMany
        .mockResolvedValueOnce([
          {
            id: 'a',
            status: 'PENDING',
            providerId: 'p',
            requesterId: 'c',
            serviceName: 'S',
          },
        ])
        .mockResolvedValueOnce([]);
      mockPrismaService.serviceRequest.updateMany.mockResolvedValueOnce({
        count: 0,
      });
      expect(await service.expireInactiveRequests()).toEqual({ expired: 0 });
      expect(
        mockNotificationsService.notifyServiceRequestExpired
      ).not.toHaveBeenCalled();
    });
  });

  describe('getMyServiceRequests: filtros y conteos', () => {
    it('filtra por grupo de estados y devuelve conteos de toda la vista', async () => {
      mockPrismaService.serviceRequest.groupBy.mockResolvedValue([
        { status: 'PENDING', _count: { _all: 3 } },
        { status: 'CLOSED', _count: { _all: 40 } },
      ]);
      const res = await service.getMyServiceRequests(
        'provider-1',
        1,
        20,
        'provider',
        {
          status: 'IN_PROGRESS,PAUSED,HACKED',
          search: ' ana ',
        }
      );
      expect(res.counts).toEqual({ PENDING: 3, CLOSED: 40 });
      const where =
        mockPrismaService.serviceRequest.findMany.mock.calls[0][0].where;
      expect(where.status).toEqual({ in: ['IN_PROGRESS', 'PAUSED'] });
      expect(where.providerId).toBe('provider-1');
      expect(where.OR).toHaveLength(3);
      // los conteos ignoran el filtro de estado
      expect(
        mockPrismaService.serviceRequest.groupBy.mock.calls[0][0].where.status
      ).toBeUndefined();
    });
  });

  describe('disputeServiceRequest', () => {
    it('rejects if the caller is neither the provider nor the requester', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED' })
      );
      await expect(
        service.disputeServiceRequest(
          'req-1',
          'stranger',
          'No llegó nunca el técnico'
        )
      ).rejects.toThrow(ForbiddenException);
      expect(mockEscrowService.openDispute).not.toHaveBeenCalled();
    });

    it('rejects disputing a request that is not CONTACTED', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'PENDING' })
      );
      await expect(
        service.disputeServiceRequest(
          'req-1',
          'client-1',
          'No llegó nunca el técnico'
        )
      ).rejects.toThrow(
        'Solo se puede disputar una solicitud aceptada que siga en curso'
      );
    });

    it('opens the dispute via EscrowFacade and notifies the counterparty (provider) when the client disputes', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED' })
      );

      await service.disputeServiceRequest(
        'req-1',
        'client-1',
        'No llegó el pedido'
      );

      expect(mockEscrowService.openDispute).toHaveBeenCalledWith({
        entityType: 'SERVICE_REQUEST',
        entityId: 'req-1',
        raisedById: 'client-1',
        reason: 'No llegó el pedido',
      });
      expect(
        mockNotificationsService.notifyEscrowDisputeOpened
      ).toHaveBeenCalledWith('provider-1', 'Servicio Uno');
    });

    it('notifies the counterparty (client) when the provider disputes', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED' })
      );

      await service.disputeServiceRequest(
        'req-1',
        'provider-1',
        'Cliente no confirma'
      );

      expect(
        mockNotificationsService.notifyEscrowDisputeOpened
      ).toHaveBeenCalledWith('client-1', 'Servicio Uno');
    });
  });

  describe('proposePriceChange', () => {
    const dto = {
      proposedPrice: 150,
      note: 'Repuesto extra',
      items: [{ fields: { sku: 'X1' } }],
    };

    it('rejects if the request is not CONTACTED', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'PENDING', price: 100 })
      );

      await expect(
        service.proposePriceChange('req-1', 'provider-1', dto as any)
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects if a PENDING proposal already exists', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED', price: 100 })
      );
      mockPrismaService.serviceRequestPriceChangeProposal.findFirst.mockResolvedValue(
        { id: 'existing', status: 'PENDING' }
      );

      await expect(
        service.proposePriceChange('req-1', 'provider-1', dto as any)
      ).rejects.toThrow(
        'Ya existe una propuesta de aumento pendiente de respuesta del cliente'
      );
    });

    it('rejects if proposedPrice is not greater than the current price', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED', price: 200 })
      );
      mockPrismaService.serviceRequestPriceChangeProposal.findFirst.mockResolvedValue(
        null
      );

      await expect(
        service.proposePriceChange('req-1', 'provider-1', {
          ...dto,
          proposedPrice: 150,
        } as any)
      ).rejects.toThrow('El precio propuesto debe ser mayor al precio actual');
    });

    it('rejects if the caller is not the provider', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED', price: 100 })
      );

      await expect(
        service.proposePriceChange('req-1', 'someone-else', dto as any)
      ).rejects.toThrow(ForbiddenException);
    });

    it('creates the proposal with the correct delta and notifies the client', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED', price: 100 })
      );
      mockPrismaService.serviceRequestPriceChangeProposal.findFirst.mockResolvedValue(
        null
      );
      mockPrismaService.serviceRequestPriceChangeProposal.create.mockResolvedValue(
        { id: 'proposal-1', deltaAmount: 50 }
      );

      await service.proposePriceChange('req-1', 'provider-1', dto as any);

      expect(
        mockPrismaService.serviceRequestPriceChangeProposal.create
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            serviceRequestId: 'req-1',
            previousPrice: 100,
            proposedPrice: 150,
            deltaAmount: money(50),
            proposedBy: 'provider-1',
          }),
        })
      );
      expect(
        mockNotificationsService.notifyPriceChangeProposed
      ).toHaveBeenCalledWith('client-1', 'Proveedor Uno', 'Servicio Uno', 50);
    });
  });

  describe('approvePriceChangeProposal', () => {
    function baseProposal(overrides: Partial<any> = {}) {
      return {
        id: 'proposal-1',
        status: 'PENDING',
        previousPrice: 100,
        proposedPrice: 150,
        deltaAmount: 50,
        items: [
          {
            id: 'item-1',
            fields: { sku: 'X1' },
            notes: null,
            photos: [],
            videos: [],
          },
        ],
        serviceRequest: baseRequest({
          status: 'CONTACTED',
          price: 100,
          escrowAmount: 100,
          escrowStatus: 'HELD',
        }),
        ...overrides,
      };
    }

    it('rejects if the proposal is not PENDING', async () => {
      mockPrismaService.serviceRequestPriceChangeProposal.findUnique.mockResolvedValue(
        baseProposal({ status: 'APPROVED' })
      );

      await expect(
        service.approvePriceChangeProposal('proposal-1', 'client-1')
      ).rejects.toThrow('Esta propuesta ya fue resuelta');
    });

    it('doble aprobación: si otra ya reclamó la propuesta no duplica ítems', async () => {
      mockPrismaService.serviceRequestPriceChangeProposal.findUnique.mockResolvedValue(
        baseProposal()
      );
      mockPrismaService.serviceRequestPriceChangeProposal.updateMany.mockResolvedValueOnce(
        { count: 0 }
      );

      await expect(
        service.approvePriceChangeProposal('proposal-1', 'client-1')
      ).rejects.toThrow('Esta propuesta ya fue resuelta');
      expect(
        mockPrismaService.serviceRequestItem.create
      ).not.toHaveBeenCalled();
    });

    it('rejects if the caller is not the requester', async () => {
      mockPrismaService.serviceRequestPriceChangeProposal.findUnique.mockResolvedValue(
        baseProposal()
      );

      await expect(
        service.approvePriceChangeProposal('proposal-1', 'someone-else')
      ).rejects.toThrow(ForbiddenException);
    });

    it('holds escrow with the delta only (not the total price) and syncs price/escrowAmount together — closes the original desync bug', async () => {
      mockPrismaService.serviceRequestPriceChangeProposal.findUnique.mockResolvedValue(
        baseProposal()
      );
      mockPlatformFeesService.resolveFeeConfig = jest
        .fn()
        .mockResolvedValue(null);
      mockPrismaService.serviceRequestPriceChangeProposal.findUnique
        .mockResolvedValueOnce(baseProposal())
        .mockResolvedValueOnce({
          id: 'proposal-1',
          status: 'APPROVED',
          items: [],
        });

      await service.approvePriceChangeProposal('proposal-1', 'client-1');

      expect(mockEscrowService.hold).toHaveBeenCalledWith({
        entityType: 'SERVICE_REQUEST',
        entityId: 'req-1',
        payerId: 'client-1',
        payeeId: 'provider-1',
        deltaAmount: money(50),
        referenceOverride: 'ESCROW-HOLD-INCREASE-proposal-1',
      });
      expect(mockPrismaService.$transaction).toHaveBeenCalled();
      expect(mockPrismaService.serviceRequest.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            price: money(150),
            escrowAmount: money(150),
          }),
        })
      );
      expect(mockPrismaService.serviceRequestItem.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            serviceRequestId: 'req-1',
            sortOrder: 0,
          }),
        })
      );
      expect(
        mockNotificationsService.notifyPriceChangeApproved
      ).toHaveBeenCalledWith('provider-1', 'Cliente Uno', 'Servicio Uno', 50);
    });

    it('marks APPROVED_PENDING_FUNDS on insufficient funds, without touching price/escrowAmount yet', async () => {
      mockPrismaService.serviceRequestPriceChangeProposal.findUnique.mockResolvedValue(
        baseProposal()
      );
      (mockEscrowService.hold as jest.Mock).mockRejectedValueOnce(
        new InsufficientEscrowFundsError('no funds')
      );

      await service.approvePriceChangeProposal('proposal-1', 'client-1');

      expect(
        mockPrismaService.serviceRequestPriceChangeProposal.updateMany
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'proposal-1', status: 'PENDING' },
          data: expect.objectContaining({ status: 'APPROVED_PENDING_FUNDS' }),
        })
      );
      expect(mockPrismaService.serviceRequest.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { escrowStatus: 'PENDING_FUNDS' } })
      );
      expect(
        mockNotificationsService.notifyPriceChangeApprovedPendingFunds
      ).toHaveBeenCalled();
    });

    it('con pago directo (sin garantía) el aumento solo cambia el precio, aun con Pago Protegido apagado', async () => {
      const prev = process.env.PROTECTED_PAYMENTS_ENABLED;
      delete process.env.PROTECTED_PAYMENTS_ENABLED;
      try {
        mockPrismaService.serviceRequestPriceChangeProposal.findUnique.mockResolvedValue(
          baseProposal({
            serviceRequest: baseRequest({
              status: 'CONTACTED',
              price: 100,
              escrowStatus: 'NONE',
            }),
          })
        );

        await service.approvePriceChangeProposal('proposal-1', 'client-1');

        expect(mockEscrowService.hold).not.toHaveBeenCalled();
        const [args] = mockPrismaService.serviceRequest.update.mock.calls[0];
        expect(args.data.price.toString()).toBe('150');
        expect(args.data).not.toHaveProperty('escrowAmount');
        expect(
          mockPrismaService.serviceRequestPriceChangeProposal.updateMany
        ).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ status: 'APPROVED' }),
          })
        );
      } finally {
        if (prev === undefined) delete process.env.PROTECTED_PAYMENTS_ENABLED;
        else process.env.PROTECTED_PAYMENTS_ENABLED = prev;
      }
    });
  });

  describe('rejectPriceChangeProposal', () => {
    it('marks REJECTED without touching price/items and notifies the provider', async () => {
      mockPrismaService.serviceRequestPriceChangeProposal.findUnique.mockResolvedValue(
        {
          id: 'proposal-1',
          status: 'PENDING',
          deltaAmount: 50,
          serviceRequest: baseRequest({ status: 'CONTACTED', price: 100 }),
        }
      );

      await service.rejectPriceChangeProposal(
        'proposal-1',
        'client-1',
        'Muy caro'
      );

      expect(
        mockPrismaService.serviceRequestPriceChangeProposal.updateMany
      ).toHaveBeenCalledWith({
        where: { id: 'proposal-1', status: 'PENDING' },
        data: {
          status: 'REJECTED',
          resolvedBy: 'client-1',
          resolvedAt: expect.any(Date),
          rejectionReason: 'Muy caro',
        },
      });
      expect(mockPrismaService.serviceRequest.update).not.toHaveBeenCalled();
      expect(
        mockNotificationsService.notifyPriceChangeRejected
      ).toHaveBeenCalledWith(
        'provider-1',
        'Cliente Uno',
        'Servicio Uno',
        50,
        'Muy caro'
      );
    });

    it('rejects if the caller is not the requester', async () => {
      mockPrismaService.serviceRequestPriceChangeProposal.findUnique.mockResolvedValue(
        {
          id: 'proposal-1',
          status: 'PENDING',
          serviceRequest: baseRequest({ status: 'CONTACTED' }),
        }
      );

      await expect(
        service.rejectPriceChangeProposal('proposal-1', 'someone-else')
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('updateServiceRequest — proposal invalidation', () => {
    it('invalidates a PENDING proposal when the request transitions to a terminal status', async () => {
      // PENDING -> REJECTED is a valid transition (unlike CONTACTED -> REJECTED, which
      // is not reachable via updateServiceRequest — CONTACTED only closes via
      // confirmServiceRequestCompletion). This test exercises the invalidation path
      // regardless of which terminal status is reached.
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'PENDING' })
      );
      mockPrismaService.serviceRequestPriceChangeProposal.updateMany.mockResolvedValue(
        { count: 1 }
      );

      await service.updateServiceRequest('req-1', 'provider-1', {
        status: 'REJECTED',
      });

      expect(
        mockPrismaService.serviceRequestPriceChangeProposal.updateMany
      ).toHaveBeenCalledWith({
        where: { serviceRequestId: 'req-1', status: 'PENDING' },
        data: { status: 'INVALIDATED', resolvedAt: expect.any(Date) },
      });
      expect(
        mockNotificationsService.notifyPriceChangeProposalInvalidated
      ).toHaveBeenCalledWith('provider-1', 'Servicio Uno');
    });
  });
  describe('terminado por el proveedor y cierre automático', () => {
    it('el proveedor marca terminado y el cliente recibe el aviso con el plazo', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED', escrowStatus: 'HELD' })
      );

      const res = await service.markServiceRequestDone('req-1', 'provider-1');

      expect(res.providerCompletedAt).toBeInstanceOf(Date);
      expect(
        mockNotificationsService.notifyServiceRequestProviderCompleted
      ).toHaveBeenCalledWith(
        'client-1',
        'Proveedor Uno',
        'Servicio Uno',
        'req-1',
        72
      );
    });

    it('no se marca terminado con la garantía sin pagar ni con disputa abierta', async () => {
      for (const escrowStatus of ['PENDING_FUNDS', 'DISPUTED']) {
        mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
          baseRequest({ status: 'CONTACTED', escrowStatus })
        );
        await expect(
          service.markServiceRequestDone('req-1', 'provider-1')
        ).rejects.toThrow();
      }
      expect(mockPrismaService.serviceRequest.update).not.toHaveBeenCalled();
    });

    it('solo el proveedor de la solicitud puede marcarla terminada', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED' })
      );
      await expect(
        service.markServiceRequestDone('req-1', 'client-1')
      ).rejects.toThrow('No tienes permiso');
    });

    it('cierra solo las vencidas y sin disputa, cobra la comisión y libera la garantía', async () => {
      const done = new Date(Date.now() - 73 * 3600 * 1000);
      mockPrismaService.serviceRequest.findMany.mockResolvedValue([
        {
          id: 'req-1',
          providerId: 'provider-1',
          requesterId: 'client-1',
          serviceName: 'Servicio Uno',
        },
      ]);
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({
          status: 'CONTACTED',
          price: 50,
          escrowStatus: 'HELD',
          escrowAmount: 50,
          providerCompletedAt: done,
        })
      );
      (mockPlatformFeesService.resolveFeeConfig as jest.Mock).mockResolvedValue(
        { payer: 'PROVIDER', rate: 0.1 }
      );
      (mockPlatformFeesService.calculateFee as jest.Mock).mockReturnValue({
        feeAmount: 5,
      });

      const res = await service.closeUnconfirmedCompletions();

      expect(res).toEqual({ checked: 1, closed: 1 });
      const [where] = mockPrismaService.serviceRequest.findMany.mock.calls[0];
      expect(where.where.escrowStatus).toEqual({
        notIn: ['DISPUTED', 'PENDING_FUNDS'],
      });
      expect(mockPlatformFeesService.chargeProviderFee).toHaveBeenCalled();
      expect(mockEscrowService.release).toHaveBeenCalledWith(
        expect.objectContaining({ payeeId: 'provider-1' })
      );
      expect(
        mockPrismaService.serviceRequestStatusHistory.create
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            changedBy: null,
            newStatus: 'CLOSED',
          }),
        })
      );
      expect(
        mockNotificationsService.notifyServiceRequestAutoClosed
      ).toHaveBeenCalledWith('provider-1', 'client-1', 'Servicio Uno');
    });

    it('el cierre automático se niega si la solicitud entró en disputa entre tanto', async () => {
      mockPrismaService.serviceRequest.findMany.mockResolvedValue([
        {
          id: 'req-1',
          providerId: 'provider-1',
          requesterId: 'client-1',
          serviceName: 'S',
        },
      ]);
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({
          status: 'CONTACTED',
          escrowStatus: 'DISPUTED',
          providerCompletedAt: new Date(0),
        })
      );

      const res = await service.closeUnconfirmedCompletions();

      expect(res).toEqual({ checked: 1, closed: 0 });
      expect(mockPrismaService.serviceRequest.update).not.toHaveBeenCalled();
    });

    it('sin cierre automático, nadie más que el cliente puede confirmar', async () => {
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED' })
      );
      await expect(
        service.confirmServiceRequestCompletion('req-1', 'provider-1')
      ).rejects.toThrow('No tienes permiso');
    });
  });

  describe('disputas de solicitudes', () => {
    const disputeRow = {
      id: 'disp-1',
      escrow: { entityType: 'SERVICE_REQUEST', entityId: 'req-1', amount: 50 },
    };

    it('pide explicar el problema (mínimo 10 caracteres)', async () => {
      await expect(
        service.disputeServiceRequest('req-1', 'client-1', 'mal')
      ).rejects.toThrow('mínimo 10 caracteres');
      expect(mockEscrowService.openDispute).not.toHaveBeenCalled();
    });

    it('reembolso total: cancela la solicitud y no cobra comisión', async () => {
      mockPrismaService.escrowDispute.findUnique.mockResolvedValue(disputeRow);
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED', escrowStatus: 'DISPUTED' })
      );
      (mockEscrowService.resolveDispute as jest.Mock).mockResolvedValue({
        id: 'disp-1',
        releaseAmount: 0,
        refundAmount: 50,
      });

      const res = await service.resolveServiceRequestDispute(
        'admin-1',
        'disp-1',
        { resolution: 'REFUND_FULL' }
      );

      expect(res.serviceRequestStatus).toBe('CANCELLED');
      expect(mockPlatformFeesService.chargeProviderFee).not.toHaveBeenCalled();
      expect(mockPrismaService.serviceRequest.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'CANCELLED' }),
        })
      );
    });

    it('reparto: cierra la solicitud y cobra la comisión solo sobre lo liberado', async () => {
      mockPrismaService.escrowDispute.findUnique.mockResolvedValue(disputeRow);
      mockPrismaService.serviceRequest.findUnique.mockResolvedValue(
        baseRequest({ status: 'CONTACTED', escrowStatus: 'DISPUTED' })
      );
      (mockEscrowService.resolveDispute as jest.Mock).mockResolvedValue({
        id: 'disp-1',
        releaseAmount: 30,
        refundAmount: 20,
      });
      (mockPlatformFeesService.resolveFeeConfig as jest.Mock).mockResolvedValue(
        { payer: 'PROVIDER', rate: 0.1 }
      );
      (mockPlatformFeesService.calculateFee as jest.Mock).mockReturnValue({
        feeAmount: 3,
      });

      const res = await service.resolveServiceRequestDispute(
        'admin-1',
        'disp-1',
        { resolution: 'SPLIT', releaseAmount: 30, refundAmount: 20 }
      );

      expect(res.serviceRequestStatus).toBe('CLOSED');
      expect(mockPlatformFeesService.calculateFee).toHaveBeenCalledWith(
        30,
        expect.anything()
      );
      expect(mockPlatformFeesService.chargeProviderFee).toHaveBeenCalledWith(
        'SERVICE_REQUEST',
        'provider-1',
        3,
        'FEE-SVC-req-1',
        expect.objectContaining({ disputeId: 'disp-1' })
      );
    });

    it('una disputa que no es de solicitud de servicio no se resuelve por acá', async () => {
      mockPrismaService.escrowDispute.findUnique.mockResolvedValue({
        id: 'disp-2',
        escrow: { entityType: 'CATALOG_ORDER', entityId: 'o1' },
      });
      await expect(
        service.resolveServiceRequestDispute('admin-1', 'disp-2', {
          resolution: 'REFUND_FULL',
        })
      ).rejects.toThrow('Disputa no encontrada');
      expect(mockEscrowService.resolveDispute).not.toHaveBeenCalled();
    });
  });

  describe('garantías sin pagar', () => {
    const stale = () =>
      baseRequest({
        status: 'CONTACTED',
        escrowStatus: 'PENDING_FUNDS',
        statusUpdatedAt: new Date(Date.now() - 80 * 3600 * 1000),
      });

    it('cancela la solicitud cuya garantía inicial no se pagó en 72 h', async () => {
      mockPrismaService.serviceRequest.findMany.mockResolvedValue([stale()]);

      const res = await service.expireUnpaidGuarantees();

      expect(res).toEqual({ cancelled: 1, increasesExpired: 0 });
      expect(mockPrismaService.serviceRequest.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'req-1',
            status: 'CONTACTED',
            escrowStatus: 'PENDING_FUNDS',
          },
          data: expect.objectContaining({
            status: 'CANCELLED',
            escrowStatus: 'NONE',
          }),
        })
      );
      expect(
        mockNotificationsService.notifyGuaranteeExpired
      ).toHaveBeenCalledWith(
        'provider-1',
        'client-1',
        'Servicio Uno',
        'request'
      );
    });

    it('no toca las que tienen un pago reportado en revisión', async () => {
      mockPrismaService.escrowFundingReport.findMany.mockResolvedValue([
        { sourceId: 'req-1' },
      ]);
      mockPrismaService.serviceRequest.findMany.mockResolvedValue([stale()]);

      const res = await service.expireUnpaidGuarantees();

      expect(res.cancelled).toBe(0);
      expect(
        mockPrismaService.serviceRequest.updateMany
      ).not.toHaveBeenCalled();
    });

    it('un aumento aprobado sin pagar caduca y la garantía original sigue retenida', async () => {
      mockPrismaService.serviceRequestPriceChangeProposal.findMany.mockResolvedValue(
        [
          {
            id: 'prop-1',
            serviceRequest: baseRequest({
              status: 'CONTACTED',
              escrowStatus: 'PENDING_FUNDS',
            }),
          },
        ]
      );

      const res = await service.expireUnpaidGuarantees();

      expect(res).toEqual({ cancelled: 0, increasesExpired: 1 });
      expect(
        mockPrismaService.serviceRequestPriceChangeProposal.update
      ).toHaveBeenCalledWith({
        where: { id: 'prop-1' },
        data: { status: 'INVALIDATED' },
      });
      expect(mockPrismaService.serviceRequest.update).toHaveBeenCalledWith({
        where: { id: 'req-1' },
        data: { escrowStatus: 'HELD' },
      });
    });

    it('la búsqueda de garantías iniciales excluye las que esperan un aumento', async () => {
      await service.expireUnpaidGuarantees();
      const [args] = mockPrismaService.serviceRequest.findMany.mock.calls[0];
      expect(args.where.priceChangeProposals).toEqual({
        none: { status: 'APPROVED_PENDING_FUNDS' },
      });
    });
  });
});

describe('ServicesService — alta y edición de servicios', () => {
  let service: ServicesService;
  let prisma: any;
  let planLimits: any;
  let categoryScope: any;

  const dto = { name: 'Delivery express', price: 5 };

  beforeEach(async () => {
    prisma = {
      service: {
        create: jest
          .fn()
          .mockImplementation(({ data }) => Promise.resolve(data)),
        update: jest
          .fn()
          .mockImplementation(({ data }) => Promise.resolve(data)),
        findUnique: jest
          .fn()
          .mockResolvedValue({ userId: 'u1', status: 'PAUSED' }),
        delete: jest.fn().mockResolvedValue({}),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      serviceRequest: {
        count: jest.fn().mockResolvedValue(0),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      serviceModality: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { value: 'IN_PERSON' },
            { value: 'REMOTE' },
            { value: 'ANY' },
          ]),
      },
      serviceCategory: { findMany: jest.fn().mockResolvedValue([]) },
    };
    planLimits = { assertServiceLimit: jest.fn().mockResolvedValue(undefined) };
    categoryScope = {
      getUserCategoryId: jest.fn().mockResolvedValue('cat-transporte'),
      filterByCategory: jest.fn((items: any[]) => items),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ServicesService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: {} },
        { provide: PLATFORM_FEES_FACADE, useValue: {} },
        { provide: PLAN_LIMITS_FACADE, useValue: planLimits },
        { provide: ESCROW_FACADE, useValue: {} },
        { provide: REPUTATION_FACADE, useValue: {} },
        {
          provide: ServiceLeadFeeService,
          useValue: { isEnabled: () => false },
        },
        { provide: CategoryScopeService, useValue: categoryScope },
      ],
    }).compile();
    service = module.get(ServicesService);
  });

  describe('getMyServices: solicitudes por servicio', () => {
    it('agrega el total y las solicitudes en curso a cada servicio', async () => {
      prisma.service.findMany.mockResolvedValue([{ id: 's1' }, { id: 's2' }]);
      prisma.service.count.mockResolvedValue(2);
      prisma.serviceRequest.groupBy.mockResolvedValue([
        { serviceId: 's1', status: 'CLOSED', _count: { _all: 4 } },
        { serviceId: 's1', status: 'IN_PROGRESS', _count: { _all: 1 } },
      ]);
      const res = await service.getMyServices('u1', {} as any);
      expect(res.data[0]).toMatchObject({
        id: 's1',
        requestCount: 5,
        openRequestCount: 1,
      });
      expect(res.data[1]).toMatchObject({
        id: 's2',
        requestCount: 0,
        openRequestCount: 0,
      });
    });
  });

  describe('deleteService', () => {
    it('borra un servicio que nunca tuvo solicitudes', async () => {
      await service.deleteService('s1', 'u1');
      expect(prisma.service.delete).toHaveBeenCalledWith({
        where: { id: 's1' },
      });
    });

    it('no borra si tiene solicitudes en curso', async () => {
      prisma.serviceRequest.count.mockResolvedValueOnce(2);
      await expect(service.deleteService('s1', 'u1')).rejects.toThrow(
        'en curso'
      );
      expect(prisma.service.delete).not.toHaveBeenCalled();
    });

    it('no borra si tiene historial: pide archivarlo', async () => {
      prisma.serviceRequest.count
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(5);
      await expect(service.deleteService('s1', 'u1')).rejects.toThrow(
        'Archívalo'
      );
      expect(prisma.service.delete).not.toHaveBeenCalled();
    });
  });

  it('exige categoría si el rubro del usuario tiene categorías disponibles', async () => {
    prisma.serviceCategory.findMany.mockResolvedValue([
      { userCategoryIds: [] },
    ]);
    await expect(service.createService('u1', dto as any)).rejects.toThrow(
      'Elige una categoría'
    );
    expect(prisma.service.create).not.toHaveBeenCalled();
  });

  it('permite crear sin categoría si el rubro no tiene catálogo (cold-start)', async () => {
    await service.createService('u1', dto as any);
    expect(prisma.service.create).toHaveBeenCalled();
  });

  it('rechaza modalidades fuera del catálogo activo', async () => {
    await expect(
      service.createService('u1', {
        ...dto,
        categoryId: 'c1',
        modalities: ['TELEPORT'],
      } as any)
    ).rejects.toThrow('Modalidad no disponible: TELEPORT');
  });

  it("normaliza 'ANY' combinado con otras modalidades a solo 'ANY'", async () => {
    await service.createService('u1', {
      ...dto,
      categoryId: 'c1',
      modalities: ['IN_PERSON', 'ANY', 'IN_PERSON'],
    } as any);
    expect(prisma.service.create.mock.calls[0][0].data.modalities).toEqual([
      'ANY',
    ]);
  });

  it('reactivar un servicio desde el formulario de edición respeta el límite del plan', async () => {
    planLimits.assertServiceLimit.mockRejectedValue(
      new Error('Límite del plan')
    );
    await expect(
      service.updateService('s1', 'u1', { status: 'ACTIVE' } as any)
    ).rejects.toThrow('Límite del plan');
    expect(prisma.service.update).not.toHaveBeenCalled();
  });

  it('editar sin cambiar a ACTIVE no consulta el límite', async () => {
    await service.updateService('s1', 'u1', { name: 'Nuevo nombre' } as any);
    expect(planLimits.assertServiceLimit).not.toHaveBeenCalled();
    expect(prisma.service.update).toHaveBeenCalled();
  });
});
