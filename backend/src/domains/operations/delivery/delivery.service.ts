import {
  Injectable,
  Inject,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import type { DeliveryFacade } from './delivery.facade';
import { v4 as uuidv4 } from 'uuid';
import { randomInt } from 'crypto';
import { round } from '../../../common/money/money';
import {
  caracasDateTime,
  caracasDayStart,
  caracasYmdOf,
} from '../../../common/utils/caracas-date.util';
import { PrismaService } from '../../../prisma/prisma.service';
import { CommerceResolverService } from '../../../common/commerce-resolver/commerce-resolver.service';
import { NotificationsService } from '../../engagement/notifications/notifications.service';
import { TelegramService } from '../../engagement/telegram/telegram.service';
import { MailService } from '../../engagement/mail/mail.service';
import { CreateDriverDto } from './dto/create-driver.dto';
import { UpdateDriverDto } from './dto/update-driver.dto';
import { InviteDriverDto } from './dto/invite-driver.dto';
import { CreateDeliveryDto } from './dto/create-delivery.dto';
import { UpdateDeliveryDto } from './dto/update-delivery.dto';
import { QueryDeliveriesDto } from './dto/query-delivery.dto';
import {
  DeliveryStatus,
  DriverStatus,
  DriverInvitationStatus,
  KycStatus,
  DeliveryCollection,
} from '@prisma/client';
import {
  ReputationFacade,
  REPUTATION_FACADE,
} from '../../reputation/reputation.facade';
import { TrackingService } from './tracking/tracking.service';
import { TrackingGateway } from './tracking/tracking.gateway';
import { promises as fsp } from 'fs';
import { join } from 'path';
import {
  PROOF_DIR,
  PROOF_EXTENSIONS,
  deleteProofFile,
  ensureProofDir,
} from './delivery-proof.util';

const DRIVER_INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días
const LEGACY_DRIVER_GRACE_MS = 30 * 24 * 60 * 60 * 1000; // 30 días

// Los días se cuentan en hora de Caracas (UTC-4): el servidor corre en UTC y
// con `getDate()` el «hoy» de las estadísticas cambiaba a las 8 pm de Caracas.
function startOfDay(d: Date) {
  return caracasDayStart(d);
}
function endOfDay(d: Date) {
  return new Date(caracasDayStart(d, 1).getTime() - 1);
}
/** Inicio del día de Caracas de lo que mandó el cliente (YYYY-MM-DD o ISO). */
function startOfRequestedDay(value: string): Date {
  const ymd = caracasYmdOf(value);
  if (!ymd) throw new BadRequestException('Fecha inválida');
  return caracasDateTime(ymd);
}

// Avances que puede hacer el repartidor desde su app (nunca hacia atrás ni
// cancelar: eso lo decide el comercio).
const DRIVER_TRANSITIONS: Partial<Record<DeliveryStatus, DeliveryStatus[]>> = {
  [DeliveryStatus.ASSIGNED]: [DeliveryStatus.PICKING_UP, DeliveryStatus.FAILED],
  [DeliveryStatus.PICKING_UP]: [
    DeliveryStatus.IN_TRANSIT,
    DeliveryStatus.FAILED,
  ],
  [DeliveryStatus.IN_TRANSIT]: [
    DeliveryStatus.DELIVERED,
    DeliveryStatus.FAILED,
  ],
};

/** Código de 4 dígitos que el cliente le da al repartidor al recibir. */
export function generateDeliveryCode(): string {
  return String(randomInt(0, 10000)).padStart(4, '0');
}

@Injectable()
export class DeliveryService implements DeliveryFacade {
  private readonly logger = new Logger(DeliveryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly commerceResolver: CommerceResolverService,
    private readonly notifications: NotificationsService,
    private readonly telegram: TelegramService,
    private readonly mail: MailService,
    private readonly i18n: I18nService,
    @Inject(REPUTATION_FACADE) private readonly reputation: ReputationFacade,
    private readonly tracking: TrackingService,
    private readonly trackingGateway: TrackingGateway
  ) {}

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private async getCommerceId(userId: string): Promise<string> {
    return this.commerceResolver.resolve(userId);
  }

  private async assertDriverOwnership(driverId: string, commerceId: string) {
    const driver = await this.prisma.driver.findUnique({
      where: { id: driverId },
    });
    if (!driver)
      throw new NotFoundException(this.i18n.t('delivery.driver.not_found'));
    if (driver.commerceId !== commerceId)
      throw new ForbiddenException(this.i18n.t('common.errors.access_denied'));
    return driver;
  }

  // Un driver solo puede recibir una nueva asignación si: (a) ya tiene cuenta
  // propia con KYC aprobado, o (b) todavía está dentro de su periodo de
  // gracia como driver legado sin cuenta (ver LEGACY_DRIVER_GRACE_MS).
  private async assertDriverAssignable(driverId: string) {
    const driver = await this.prisma.driver.findUnique({
      where: { id: driverId },
      include: { user: { select: { kycStatus: true } } },
    });
    if (!driver)
      throw new NotFoundException(this.i18n.t('delivery.driver.not_found'));

    if (driver.userId) {
      if (driver.user?.kycStatus !== KycStatus.APPROVED) {
        throw new ForbiddenException(
          this.i18n.t('delivery.driver.kyc_required')
        );
      }
      return driver;
    }

    if (driver.graceUntil && driver.graceUntil < new Date()) {
      throw new ForbiddenException(
        this.i18n.t('delivery.driver.grace_expired')
      );
    }

    return driver;
  }

  // Entregas en curso: el repartidor está ocupado mientras tenga alguna.
  private static readonly ACTIVE_STATUSES: DeliveryStatus[] = [
    DeliveryStatus.ASSIGNED,
    DeliveryStatus.PICKING_UP,
    DeliveryStatus.IN_TRANSIT,
  ];

  // Libera al repartidor solo si no le queda otra entrega en curso (antes se
  // marcaba AVAILABLE al cerrar una, aunque tuviera otra en la calle) y sin
  // pisar un estado que él mismo puso (OFFLINE/INACTIVE).
  private async releaseDriver(driverId: string, exceptDeliveryId: string) {
    const stillBusy = await this.prisma.delivery.count({
      where: {
        driverId,
        id: { not: exceptDeliveryId },
        status: { in: DeliveryService.ACTIVE_STATUSES },
      },
    });
    if (stillBusy > 0) return;
    await this.prisma.driver.updateMany({
      where: { id: driverId, status: DriverStatus.ON_DELIVERY },
      data: { status: DriverStatus.AVAILABLE },
    });
  }

  private async assertDeliveryOwnership(
    deliveryId: string,
    commerceId: string
  ) {
    const delivery = await this.prisma.delivery.findUnique({
      where: { id: deliveryId },
    });
    if (!delivery)
      throw new NotFoundException(this.i18n.t('delivery.delivery.not_found'));
    if (delivery.commerceId !== commerceId)
      throw new ForbiddenException(this.i18n.t('common.errors.access_denied'));
    return delivery;
  }

  // Aviso de asignación: al repartidor (a su cuenta) y al cliente con cuenta.
  // Nunca frena ni hace fallar la operación.
  private notifyAssignment(
    delivery: {
      id: string;
      orderNumber: string;
      deliveryAddress: string;
      customerUserId: string | null;
    },
    driverId: string,
    commerceId: string,
    notifyDriver = true
  ) {
    void (async () => {
      const [driver, commerce] = await Promise.all([
        this.prisma.driver.findUnique({
          where: { id: driverId },
          select: { userId: true },
        }),
        this.prisma.commerce.findUnique({
          where: { id: commerceId },
          select: { name: true },
        }),
      ]);
      const commerceName = commerce?.name ?? 'el comercio';
      if (notifyDriver && driver?.userId) {
        await this.notifications.notifyDriverAssigned(driver.userId, {
          deliveryId: delivery.id,
          orderNumber: delivery.orderNumber,
          commerceName,
          address: delivery.deliveryAddress,
        });
      }
      if (delivery.customerUserId) {
        await this.notifications.notifyCustomerDeliveryStatus(
          delivery.customerUserId,
          {
            deliveryId: delivery.id,
            orderNumber: delivery.orderNumber,
            commerceName,
            status: DeliveryStatus.ASSIGNED,
          }
        );
      }
    })().catch(() => null);
  }

  /** Aviso al repartidor de que el comercio registró su rendición. */
  async notifyDriverSettlement(s: {
    driverId: string;
    commerceId: string;
    driverEarnings: { toFixed: (n: number) => string };
    cashReceived: { toFixed: (n: number) => string };
    difference: { toFixed: (n: number) => string };
  }) {
    const [driver, commerce] = await Promise.all([
      this.prisma.driver.findUnique({
        where: { id: s.driverId },
        select: { userId: true },
      }),
      this.prisma.commerce.findUnique({
        where: { id: s.commerceId },
        select: { name: true },
      }),
    ]);
    if (!driver?.userId) return;
    await this.notifications.notifyDriverSettlement(driver.userId, {
      commerceName: commerce?.name ?? 'el comercio',
      earnings: s.driverEarnings.toFixed(2),
      cashReceived: s.cashReceived.toFixed(2),
      difference: s.difference.toFixed(2),
    });
  }

  // ─── Stats ────────────────────────────────────────────────────────────────

  async getStats(userId: string) {
    const commerceId = await this.getCommerceId(userId);
    const todayStart = startOfDay(new Date());
    const todayEnd = endOfDay(new Date());

    const [
      activeDeliveries,
      todayDeliveries,
      totalDrivers,
      onlineDrivers,
      deliveredToday,
      pendingDeliveries,
      cancelledToday,
    ] = await Promise.all([
      this.prisma.delivery.count({
        where: {
          commerceId,
          status: {
            in: [
              DeliveryStatus.ASSIGNED,
              DeliveryStatus.PICKING_UP,
              DeliveryStatus.IN_TRANSIT,
            ],
          },
        },
      }),
      this.prisma.delivery.count({
        where: { commerceId, createdAt: { gte: todayStart, lte: todayEnd } },
      }),
      this.prisma.driver.count({ where: { commerceId, isActive: true } }),
      this.prisma.driver.count({
        where: { commerceId, isActive: true, status: DriverStatus.AVAILABLE },
      }),
      this.prisma.delivery.count({
        where: {
          commerceId,
          status: DeliveryStatus.DELIVERED,
          deliveredAt: { gte: todayStart, lte: todayEnd },
        },
      }),
      this.prisma.delivery.count({
        where: { commerceId, status: DeliveryStatus.PENDING },
      }),
      this.prisma.delivery.count({
        where: {
          commerceId,
          status: DeliveryStatus.CANCELLED,
          updatedAt: { gte: todayStart, lte: todayEnd },
        },
      }),
    ]);

    // Average delivery time for today's completed deliveries
    const completedToday = await this.prisma.delivery.findMany({
      where: {
        commerceId,
        status: DeliveryStatus.DELIVERED,
        deliveredAt: { gte: todayStart, lte: todayEnd },
        pickedUpAt: { not: null },
      },
      select: { pickedUpAt: true, deliveredAt: true },
    });

    let avgDeliveryTime = 0;
    if (completedToday.length > 0) {
      const totalMinutes = completedToday.reduce((sum, d) => {
        const mins =
          (d.deliveredAt!.getTime() - d.pickedUpAt!.getTime()) / 60000;
        return sum + mins;
      }, 0);
      avgDeliveryTime = Math.round(totalMinutes / completedToday.length);
    }

    return {
      activeDeliveries,
      todayDeliveries,
      totalDrivers,
      onlineDrivers,
      deliveredToday,
      pendingDeliveries,
      cancelledToday,
      avgDeliveryTime,
    };
  }

  // ─── Drivers CRUD ─────────────────────────────────────────────────────────

  async findAllDrivers(userId: string) {
    const commerceId = await this.getCommerceId(userId);
    const drivers = await this.prisma.driver.findMany({
      where: { commerceId, isActive: true },
      include: {
        user: { select: { kycStatus: true } },
        _count: {
          select: {
            deliveries: {
              where: {
                createdAt: {
                  gte: startOfDay(new Date()),
                  lte: endOfDay(new Date()),
                },
              },
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    const now = new Date();
    return drivers.map((d) => ({
      ...d,
      isAssignable: d.userId
        ? d.user?.kycStatus === KycStatus.APPROVED
        : !d.graceUntil || d.graceUntil >= now,
    }));
  }

  // Alta directa sin cuenta propia — solo por compatibilidad hacia atrás.
  // El driver resultante queda en periodo de gracia (ver LEGACY_DRIVER_GRACE_MS)
  // y no podrá recibir nuevas asignaciones una vez vencido si no se vincula a
  // una cuenta con KYC aprobado (ver assertDriverAssignable). El flujo nuevo
  // recomendado es inviteDriver().
  async createDriver(userId: string, dto: CreateDriverDto) {
    const commerceId = await this.getCommerceId(userId);
    return this.prisma.driver.create({
      data: {
        ...dto,
        commerceId,
        graceUntil: new Date(Date.now() + LEGACY_DRIVER_GRACE_MS),
      },
    });
  }

  // ─── Invitaciones de repartidor ───────────────────────────────────────────

  async listInvitations(userId: string) {
    const commerceId = await this.getCommerceId(userId);
    return this.prisma.driverInvitation.findMany({
      where: { commerceId },
      orderBy: { createdAt: 'desc' },
    });
  }

  // Endpoint público: contexto mínimo para la página de aceptación antes de
  // pedir login/registro. No expone email/teléfono de la invitación.
  async previewInvitation(token: string) {
    const invitation = await this.prisma.driverInvitation.findUnique({
      where: { token },
      include: { commerce: { select: { name: true } } },
    });
    if (!invitation)
      throw new NotFoundException(this.i18n.t('delivery.invitation.not_found'));

    const isExpired =
      invitation.status === DriverInvitationStatus.EXPIRED ||
      (invitation.status === DriverInvitationStatus.PENDING &&
        invitation.expiresAt < new Date());

    return {
      commerceName: invitation.commerce.name,
      status: isExpired ? DriverInvitationStatus.EXPIRED : invitation.status,
    };
  }

  async inviteDriver(userId: string, dto: InviteDriverDto) {
    const commerceId = await this.getCommerceId(userId);
    const normalizedEmail = dto.email.trim().toLowerCase();

    const existingPending = await this.prisma.driverInvitation.findFirst({
      where: {
        commerceId,
        email: { equals: normalizedEmail, mode: 'insensitive' },
        status: DriverInvitationStatus.PENDING,
      },
    });
    if (existingPending) {
      throw new BadRequestException(
        this.i18n.t('delivery.invitation.already_pending')
      );
    }

    const commerce = await this.prisma.commerce.findUnique({
      where: { id: commerceId },
      select: { name: true },
    });

    const invitation = await this.prisma.driverInvitation.create({
      data: {
        token: uuidv4(),
        commerceId,
        email: normalizedEmail,
        phone: dto.phone,
        name: dto.name,
        expiresAt: new Date(Date.now() + DRIVER_INVITATION_TTL_MS),
      },
    });

    this.mail
      .sendDriverInvitation(
        normalizedEmail,
        commerce?.name ?? 'Un comercio',
        invitation.token
      )
      .catch(() => null);

    return invitation;
  }

  async cancelInvitation(userId: string, invitationId: string) {
    const commerceId = await this.getCommerceId(userId);
    const invitation = await this.prisma.driverInvitation.findUnique({
      where: { id: invitationId },
    });
    if (!invitation || invitation.commerceId !== commerceId) {
      throw new NotFoundException(this.i18n.t('delivery.invitation.not_found'));
    }
    if (invitation.status !== DriverInvitationStatus.PENDING) {
      throw new BadRequestException(
        this.i18n.t('delivery.invitation.no_longer_pending')
      );
    }
    return this.prisma.driverInvitation.update({
      where: { id: invitationId },
      data: { status: DriverInvitationStatus.CANCELLED },
    });
  }

  // El repartidor invitado, ya autenticado con su propia cuenta, "reclama"
  // la invitación con el token. Se crea el Driver vinculado a su userId —
  // sin periodo de gracia, porque nace ya con cuenta propia.
  async acceptInvitation(token: string, acceptingUserId: string) {
    const now = new Date();

    // Claim the invitation and create the Driver in one transaction. The
    // conditional update is the single-use gate: concurrent requests may
    // both read PENDING, but only one can transition PENDING -> ACCEPTED.
    const result = await this.prisma.$transaction(async (tx) => {
      const invitation = await tx.driverInvitation.findUnique({
        where: { token },
      });
      if (!invitation) {
        throw new NotFoundException(
          this.i18n.t('delivery.invitation.not_found')
        );
      }
      if (invitation.status !== DriverInvitationStatus.PENDING) {
        throw new BadRequestException(
          this.i18n.t('delivery.invitation.no_longer_available')
        );
      }
      if (invitation.expiresAt <= now) {
        const expired = await tx.driverInvitation.updateMany({
          where: {
            id: invitation.id,
            status: DriverInvitationStatus.PENDING,
            expiresAt: { lte: now },
          },
          data: { status: DriverInvitationStatus.EXPIRED },
        });
        if (expired.count !== 1) {
          throw new BadRequestException(
            this.i18n.t('delivery.invitation.no_longer_available')
          );
        }
        return { expired: true as const };
      }

      const user = await tx.user.findUnique({
        where: { id: acceptingUserId },
        select: {
          firstName: true,
          lastName: true,
          phone: true,
          email: true,
          emailVerified: true,
        },
      });
      if (!user) {
        throw new NotFoundException(
          this.i18n.t('delivery.invitation.user_not_found')
        );
      }
      if (
        !user.emailVerified ||
        user.email.trim().toLowerCase() !==
          invitation.email.trim().toLowerCase()
      ) {
        throw new ForbiddenException(
          this.i18n.t('delivery.invitation.email_mismatch')
        );
      }

      const existingDriverProfile = await tx.driver.findUnique({
        where: { userId: acceptingUserId },
      });
      if (existingDriverProfile) {
        throw new BadRequestException(
          this.i18n.t('delivery.invitation.already_linked')
        );
      }

      const claimedAt = new Date();
      const claimed = await tx.driverInvitation.updateMany({
        where: {
          id: invitation.id,
          status: DriverInvitationStatus.PENDING,
          expiresAt: { gt: claimedAt },
        },
        data: {
          status: DriverInvitationStatus.ACCEPTED,
          acceptedAt: claimedAt,
        },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException(
          this.i18n.t('delivery.invitation.no_longer_available')
        );
      }

      const driver = await tx.driver.create({
        data: {
          name: invitation.name || `${user.firstName} ${user.lastName}`.trim(),
          phone: invitation.phone || user.phone || undefined,
          commerceId: invitation.commerceId,
          userId: acceptingUserId,
        },
      });
      await tx.driverInvitation.update({
        where: { id: invitation.id },
        data: { driverId: driver.id },
      });
      return {
        expired: false as const,
        driver,
        commerceId: invitation.commerceId,
      };
    });

    if (result.expired) {
      throw new BadRequestException(this.i18n.t('delivery.invitation.expired'));
    }

    this.notifications
      .notifyDriverInvitationAccepted(result.commerceId, result.driver.name)
      .catch(() => null);

    return result.driver;
  }

  async updateDriver(userId: string, driverId: string, dto: UpdateDriverDto) {
    const commerceId = await this.getCommerceId(userId);
    await this.assertDriverOwnership(driverId, commerceId);
    return this.prisma.driver.update({ where: { id: driverId }, data: dto });
  }

  async removeDriver(userId: string, driverId: string) {
    const commerceId = await this.getCommerceId(userId);
    const driver = await this.assertDriverOwnership(driverId, commerceId);
    // Soft delete: mark as inactive
    return this.prisma.driver.update({
      where: { id: driver.id },
      data: { isActive: false, status: DriverStatus.INACTIVE },
    });
  }

  async updateDriverStatus(
    userId: string,
    driverId: string,
    status: DriverStatus
  ) {
    const commerceId = await this.getCommerceId(userId);
    await this.assertDriverOwnership(driverId, commerceId);
    return this.prisma.driver.update({
      where: { id: driverId },
      data: { status },
    });
  }

  // ─── Deliveries CRUD ──────────────────────────────────────────────────────

  async findAllDeliveries(userId: string, query: QueryDeliveriesDto) {
    const commerceId = await this.getCommerceId(userId);
    const { status, driverId, dateFrom, dateTo, page = 1, limit = 50 } = query;

    const where: Record<string, unknown> = { commerceId };
    if (status) where.status = status;
    if (driverId) where.driverId = driverId;
    if (dateFrom || dateTo) {
      where.createdAt = {};
      if (dateFrom)
        (where.createdAt as Record<string, unknown>).gte =
          startOfRequestedDay(dateFrom);
      if (dateTo)
        (where.createdAt as Record<string, unknown>).lte = endOfDay(
          startOfRequestedDay(dateTo)
        );
    }

    const [items, total] = await Promise.all([
      this.prisma.delivery.findMany({
        where,
        include: {
          driver: {
            select: {
              id: true,
              name: true,
              vehicleType: true,
              vehicleModel: true,
              phone: true,
              status: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.delivery.count({ where }),
    ]);

    return { items, total, page, limit };
  }

  async findOneDelivery(userId: string, deliveryId: string) {
    const commerceId = await this.getCommerceId(userId);
    await this.assertDeliveryOwnership(deliveryId, commerceId);
    return this.prisma.delivery.findUnique({
      where: { id: deliveryId },
      include: { driver: true },
    });
  }

  private async resolveCustomerUserId(email: string): Promise<string> {
    const user = await this.prisma.user.findFirst({
      where: {
        email: { equals: email.trim(), mode: 'insensitive' },
        isActive: true,
        // Solo una cuenta con el correo verificado: si no, quien se registre
        // con el correo de otra persona recibiría su entrega y su código.
        emailVerified: true,
      },
      select: { id: true },
    });
    if (!user) {
      throw new BadRequestException(
        'No hay una cuenta de WorkPlace con ese correo verificado. Deja el campo vacío si el cliente no tiene cuenta.'
      );
    }
    return user.id;
  }

  async createDelivery(userId: string, dto: CreateDeliveryDto) {
    const commerceId = await this.getCommerceId(userId);

    // El comercio identifica al cliente por el correo de su cuenta (nadie
    // conoce un id interno). Con cuenta, el cliente sigue la entrega, recibe
    // los avisos y habla con el repartidor por chat en vez de por teléfono.
    // Un customerUserId crudo se ignora: apuntar a cualquier cuenta ajena
    // permitiría espiar su seguimiento y llenarla de avisos.
    const { customerEmail, customerUserId: _ignored, ...data } = dto;
    void _ignored;
    // Se valida antes de resolver el correo para no consultar usuarios si la
    // entrega ni siquiera puede nacer.
    this.assertCreatableStatus(dto.status);
    const customerUserId = customerEmail
      ? await this.resolveCustomerUserId(customerEmail)
      : undefined;
    return this.createDeliveryRecord(commerceId, data, customerUserId);
  }

  // Una entrega nace PENDIENTE o ASIGNADA: el resto de estados se alcanzan
  // avanzando la entrega (fechas, reputación y avisos dependen de eso).
  private assertCreatableStatus(status?: DeliveryStatus) {
    if (
      status &&
      status !== DeliveryStatus.PENDING &&
      status !== DeliveryStatus.ASSIGNED
    ) {
      throw new BadRequestException(
        'Una entrega nueva solo puede crearse como pendiente o asignada'
      );
    }
  }

  /**
   * Una entrega a partir de un pedido del catálogo (a domicilio): copia la
   * dirección, el total y el detalle del pedido, y la vincula al comprador por
   * su cuenta (el chat reemplaza al teléfono, que el comercio no recibe).
   * Un pedido tiene a lo sumo una entrega.
   */
  async createFromCatalogOrder(
    userId: string,
    catalogOrderId: string,
    driverId?: string
  ) {
    const commerceId = await this.getCommerceId(userId);
    const order = await this.prisma.catalogOrder.findUnique({
      where: { id: catalogOrderId },
      include: {
        items: true,
        delivery: { select: { id: true } },
      },
    });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    if (order.commerceId !== commerceId) {
      throw new ForbiddenException(this.i18n.t('common.errors.access_denied'));
    }
    if (order.deliveryType !== 'HOME_DELIVERY') {
      throw new BadRequestException(
        'Solo los pedidos con entrega a domicilio generan una entrega'
      );
    }
    if (order.status === 'CANCELLED' || order.status === 'CLOSED') {
      throw new BadRequestException(
        'El pedido ya está cerrado o cancelado: no se puede generar una entrega'
      );
    }
    if (order.delivery) {
      throw new ConflictException(
        'Este pedido ya tiene una entrega. Búscala en Entregas.'
      );
    }
    const address = [order.address, order.city]
      .map((v) => v?.trim())
      .filter(Boolean)
      .join(', ');
    if (!address) {
      throw new BadRequestException(
        'El pedido no trae dirección de entrega: pídesela al comprador por el chat'
      );
    }

    const fee = Number(order.deliveryFee ?? 0);
    const total = Number(round(Number(order.totalEstimate ?? 0) + fee));
    const lines = order.items
      .map((i) => `${i.quantity}× ${i.productName}`)
      .join(', ');
    const notes = [
      // Con pago protegido el comprador ya pagó a la plataforma: el
      // repartidor no debe cobrar de nuevo.
      order.escrowStatus !== 'NONE'
        ? 'Pagado por la plataforma (pago protegido): no cobrar.'
        : null,
      order.deliveryZone ? `Zona: ${order.deliveryZone}` : null,
      lines ? `Pedido: ${lines}` : null,
      order.notes?.trim() ? `Nota del comprador: ${order.notes.trim()}` : null,
    ]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 500);

    return this.createDeliveryRecord(
      commerceId,
      {
        orderNumber: `C-${order.id.slice(0, 8).toUpperCase()}`,
        customerName: order.buyerName,
        deliveryAddress: address.slice(0, 255),
        notes: notes || undefined,
        total,
        deliveryFee: fee,
        driverId,
      },
      order.requesterId ?? undefined,
      order.id
    );
  }

  private async createDeliveryRecord(
    commerceId: string,
    dto: Omit<CreateDeliveryDto, 'customerEmail' | 'customerUserId'>,
    customerUserId?: string,
    catalogOrderId?: string
  ) {
    this.assertCreatableStatus(dto.status);
    const data = dto;

    if (dto.driverId) {
      const driver = await this.prisma.driver.findUnique({
        where: { id: dto.driverId },
      });
      if (!driver || driver.commerceId !== commerceId)
        throw new BadRequestException(
          this.i18n.t('delivery.driver.not_found_in_commerce')
        );
      if (!driver.isActive)
        throw new BadRequestException(
          this.i18n.t('delivery.driver.not_active')
        );
      await this.assertDriverAssignable(dto.driverId);
    }

    // Con repartidor, la entrega nace ASIGNADA: si quedara PENDIENTE el
    // repartidor no podría avanzarla desde su app.
    const status =
      dto.status ??
      (dto.driverId ? DeliveryStatus.ASSIGNED : DeliveryStatus.PENDING);

    const delivery = await this.prisma.delivery
      .create({
        data: {
          ...data,
          ...(customerUserId ? { customerUserId } : {}),
          ...(catalogOrderId ? { catalogOrderId } : {}),
          commerceId,
          status,
          deliveryCode: generateDeliveryCode(),
        },
        include: {
          driver: {
            select: {
              id: true,
              name: true,
              vehicleType: true,
              vehicleModel: true,
              phone: true,
              status: true,
            },
          },
        },
      })
      .catch((e: { code?: string }) => {
        // Dos clics a la vez sobre el mismo pedido: el índice único deja pasar uno.
        if (catalogOrderId && e?.code === 'P2002') {
          throw new ConflictException(
            'Este pedido ya tiene una entrega. Búscala en Entregas.'
          );
        }
        throw e;
      });

    if (dto.driverId && status === DeliveryStatus.ASSIGNED) {
      await this.prisma.driver.update({
        where: { id: dto.driverId },
        data: { status: DriverStatus.ON_DELIVERY },
      });
      const trackingActive = await this.tracking.syncTrackingActive(
        delivery.id,
        status
      );
      this.trackingGateway.emitStatusUpdate(
        delivery.id,
        status,
        trackingActive
      );
      this.notifyAssignment(delivery, dto.driverId, commerceId);
    } else if (status === DeliveryStatus.PENDING && !dto.driverId) {
      this.notifyAvailableDrivers(delivery, commerceId);
    }

    return delivery;
  }

  async updateDelivery(
    userId: string,
    deliveryId: string,
    dto: UpdateDeliveryDto
  ) {
    const commerceId = await this.getCommerceId(userId);
    const current = await this.assertDeliveryOwnership(deliveryId, commerceId);

    // El estado y el repartidor tienen su propio camino (updateStatus y
    // assignDriver) porque arrastran efectos: liberar al repartidor,
    // reputación, tracking y avisos. Editando datos no se pueden saltar.
    const {
      customerEmail,
      customerUserId: _ignored,
      status: _status,
      driverId,
      ...data
    } = dto;
    void _ignored;
    void _status;

    const customerUserId = customerEmail
      ? await this.resolveCustomerUserId(customerEmail)
      : undefined;

    if (driverId && driverId !== current.driverId) {
      await this.assignDriver(userId, deliveryId, driverId);
    }

    return this.prisma.delivery.update({
      where: { id: deliveryId },
      data: { ...data, ...(customerUserId ? { customerUserId } : {}) },
      include: {
        driver: {
          select: {
            id: true,
            name: true,
            vehicleType: true,
            vehicleModel: true,
            phone: true,
            status: true,
          },
        },
      },
    });
  }

  async removeDelivery(userId: string, deliveryId: string) {
    const commerceId = await this.getCommerceId(userId);
    const delivery = await this.assertDeliveryOwnership(deliveryId, commerceId);
    await this.prisma.delivery.delete({ where: { id: deliveryId } });
    // Borrar una entrega en curso dejaba al repartidor "en entrega" para siempre.
    if (delivery.driverId) {
      await this.releaseDriver(delivery.driverId, deliveryId);
    }
  }

  async updateDeliveryStatus(
    userId: string,
    deliveryId: string,
    status: DeliveryStatus
  ) {
    const commerceId = await this.getCommerceId(userId);
    const delivery = await this.assertDeliveryOwnership(deliveryId, commerceId);
    return this.applyStatus(delivery, commerceId, status);
  }

  /**
   * El repartidor asignado avanza su entrega desde "Mis entregas". Solo hacia
   * adelante (ASSIGNED → PICKING_UP → IN_TRANSIT → DELIVERED | FAILED).
   * Entregar exige el código del cliente (prueba de entrega) y registra lo
   * cobrado; fallar exige un motivo. El comercio conserva su propio camino
   * (updateDeliveryStatus) para corregir o cerrar sin código.
   */
  async driverUpdateStatus(
    userId: string,
    deliveryId: string,
    dto: {
      status: DeliveryStatus;
      deliveryCode?: string;
      failureReason?: string;
      amountCollected?: number;
      collectedMethod?: DeliveryCollection;
    }
  ) {
    const driver = await this.prisma.driver.findUnique({ where: { userId } });
    const delivery = await this.prisma.delivery.findUnique({
      where: { id: deliveryId },
    });
    if (!delivery || !driver || delivery.driverId !== driver.id) {
      throw new NotFoundException('Entrega no encontrada');
    }
    const allowed = DRIVER_TRANSITIONS[delivery.status] ?? [];
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(
        'No puedes pasar la entrega a ese estado desde el estado actual'
      );
    }

    const extra: Record<string, unknown> = {};
    if (dto.status === DeliveryStatus.DELIVERED) {
      if (
        delivery.deliveryCode &&
        (dto.deliveryCode ?? '').trim() !== delivery.deliveryCode
      ) {
        throw new BadRequestException(
          'El código de entrega no coincide. Pídeselo al cliente.'
        );
      }
      if (!dto.collectedMethod) {
        throw new BadRequestException(
          'Indica cómo se pagó el pedido (efectivo, transferencia o ya pagado)'
        );
      }
      const collected =
        dto.collectedMethod === DeliveryCollection.PREPAID
          ? 0
          : (dto.amountCollected ?? -1);
      if (collected < 0) {
        throw new BadRequestException('Indica cuánto cobraste al entregar');
      }
      extra.collectedMethod = dto.collectedMethod;
      extra.amountCollected = round(collected);
    }
    if (dto.status === DeliveryStatus.FAILED) {
      const reason = dto.failureReason?.trim() ?? '';
      if (reason.length < 5) {
        throw new BadRequestException(
          'Explica por qué no se pudo entregar (mínimo 5 caracteres)'
        );
      }
      extra.failureReason = reason.slice(0, 300);
    }
    const updated = await this.applyStatus(
      delivery,
      delivery.commerceId,
      dto.status,
      extra
    );
    // Igual que en "Mis entregas": el repartidor nunca recibe el código.
    const { deliveryCode, ...rest } = updated;
    return { ...rest, hasDeliveryCode: !!deliveryCode };
  }

  /**
   * El pedido de catálogo se canceló: la entrega ligada se cancela también (y
   * el repartidor, si lo hay, queda libre y se entera). Nunca lanza: un fallo
   * aquí no debe deshacer la cancelación del pedido.
   */
  async cancelForCatalogOrder(
    catalogOrderId: string,
    reason: string
  ): Promise<{ cancelled: boolean }> {
    try {
      const delivery = await this.prisma.delivery.findUnique({
        where: { catalogOrderId },
        select: {
          id: true,
          status: true,
          driverId: true,
          pickedUpAt: true,
          orderNumber: true,
          customerPhone: true,
          deliveryCode: true,
          commerceId: true,
          driver: { select: { userId: true } },
        },
      });
      if (
        !delivery ||
        delivery.status === DeliveryStatus.DELIVERED ||
        delivery.status === DeliveryStatus.CANCELLED ||
        delivery.status === DeliveryStatus.FAILED
      ) {
        return { cancelled: false };
      }
      await this.applyStatus(
        delivery,
        delivery.commerceId,
        DeliveryStatus.CANCELLED,
        {
          failureReason: reason,
        }
      );
      if (delivery.driver?.userId) {
        this.notifications
          .notifyDriverDeliveryCancelled(delivery.driver.userId, {
            orderNumber: delivery.orderNumber,
          })
          .catch(() => null);
      }
      return { cancelled: true };
    } catch (e) {
      this.logger.warn(
        `No se pudo cancelar la entrega del pedido ${catalogOrderId}: ${(e as Error).message}`
      );
      return { cancelled: false };
    }
  }

  // Cambio de estado común al comercio y al repartidor: fechas, liberar al
  // repartidor, reputación, tracking en vivo y avisos.
  private async applyStatus(
    delivery: {
      id: string;
      status: DeliveryStatus;
      driverId: string | null;
      pickedUpAt: Date | null;
      orderNumber: string;
      customerPhone: string | null;
      deliveryCode?: string | null;
    },
    commerceId: string,
    status: DeliveryStatus,
    extra: Record<string, unknown> = {}
  ) {
    const deliveryId = delivery.id;
    const data: Record<string, unknown> = { status, ...extra };

    // Una entrega cerrada no se reabre ni se repite el mismo estado: antes se
    // podía "entregar" dos veces y sumar dos entregas (y reputación) al
    // repartidor, o resucitar una entrega cancelada.
    if (delivery.status === status) {
      throw new BadRequestException('La entrega ya está en ese estado');
    }
    if (
      delivery.status === DeliveryStatus.DELIVERED ||
      delivery.status === DeliveryStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'La entrega ya está cerrada y no puede cambiar de estado'
      );
    }

    if (
      status === DeliveryStatus.PICKING_UP ||
      status === DeliveryStatus.IN_TRANSIT
    ) {
      data.pickedUpAt = data.pickedUpAt ?? delivery.pickedUpAt ?? new Date();
    }
    if (status === DeliveryStatus.DELIVERED) {
      data.deliveredAt = new Date();
    }

    // Compuerta atómica: solo avanza quien vea el estado que leyó. Dos
    // peticiones simultáneas ya no pueden aplicar la misma transición.
    const claimed = await this.prisma.delivery.updateMany({
      where: { id: deliveryId, status: delivery.status },
      data,
    });
    if (claimed.count !== 1) {
      throw new ConflictException(
        'La entrega cambió mientras la actualizabas. Recárgala e inténtalo de nuevo.'
      );
    }

    if (delivery.driverId) {
      if (status === DeliveryStatus.DELIVERED) {
        await this.prisma.driver.update({
          where: { id: delivery.driverId },
          data: { totalDeliveries: { increment: 1 } },
        });
      }
      if (
        status === DeliveryStatus.DELIVERED ||
        status === DeliveryStatus.CANCELLED ||
        status === DeliveryStatus.FAILED
      ) {
        await this.releaseDriver(delivery.driverId, deliveryId);
      }
    }

    const updated = await this.prisma.delivery.findUniqueOrThrow({
      where: { id: deliveryId },
      include: {
        driver: {
          select: {
            id: true,
            name: true,
            vehicleType: true,
            vehicleModel: true,
            phone: true,
            status: true,
          },
        },
      },
    });

    if (
      delivery.driverId &&
      (status === DeliveryStatus.DELIVERED ||
        status === DeliveryStatus.CANCELLED ||
        status === DeliveryStatus.FAILED)
    ) {
      this.reputation.recalculate('DRIVER', delivery.driverId).catch(() => {});
    }

    const trackingActive = await this.tracking.syncTrackingActive(
      deliveryId,
      status
    );
    this.trackingGateway.emitStatusUpdate(deliveryId, status, trackingActive);

    this.notifications
      .notifyDeliveryStatusChange(commerceId, delivery.orderNumber, status)
      .catch(() => null);

    // El cliente con cuenta se entera de cada paso (antes solo el comercio).
    if (updated.customerUserId) {
      this.prisma.commerce
        .findUnique({ where: { id: commerceId }, select: { name: true } })
        .then((commerce) =>
          this.notifications.notifyCustomerDeliveryStatus(
            updated.customerUserId!,
            {
              deliveryId,
              orderNumber: delivery.orderNumber,
              commerceName: commerce?.name ?? 'el comercio',
              status,
              failureReason: updated.failureReason,
            }
          )
        )
        .catch(() => null);
    }

    if (delivery.customerPhone) {
      const customer = await this.prisma.customer.findFirst({
        where: { phone: delivery.customerPhone, commerceId },
        select: { id: true, telegramChatId: true },
      });
      if (customer?.telegramChatId) {
        const statusEmoji: Record<string, string> = {
          ASSIGNED: '🔔 Asignado a repartidor',
          PICKING_UP: '🏃 Repartidor en camino a recoger',
          IN_TRANSIT: '🚚 Tu pedido va en camino',
          DELIVERED: '🎉 ¡Pedido entregado!',
          CANCELLED: '❌ Entrega cancelada',
          FAILED: '⚠️ Entrega fallida — contáctanos',
        };
        const label = statusEmoji[status] ?? status;
        // Al salir el pedido, el cliente recibe el código que le dará al
        // repartidor al recibir (prueba de entrega).
        const codeLine =
          delivery.deliveryCode &&
          (status === DeliveryStatus.ASSIGNED ||
            status === DeliveryStatus.IN_TRANSIT)
            ? `\nCódigo de entrega: <b>${delivery.deliveryCode}</b> (dáselo al repartidor al recibir)`
            : '';
        this.telegram
          .sendMessage(
            customer.telegramChatId,
            `📦 <b>Entrega #${delivery.orderNumber}</b>\n${label}${codeLine}`
          )
          .catch(() => null);
      }
    }

    return updated;
  }

  async assignDriver(userId: string, deliveryId: string, driverId: string) {
    const commerceId = await this.getCommerceId(userId);
    const current = await this.assertDeliveryOwnership(deliveryId, commerceId);

    // Reasignar una entrega entregada o cancelada la "resucitaba" como
    // ASIGNADA y dejaba al repartidor ocupado sin nada que hacer.
    if (
      current.status === DeliveryStatus.DELIVERED ||
      current.status === DeliveryStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'La entrega ya está cerrada: no se puede asignar un repartidor'
      );
    }

    const driver = await this.prisma.driver.findUnique({
      where: { id: driverId },
    });
    if (!driver || driver.commerceId !== commerceId)
      throw new BadRequestException(
        this.i18n.t('delivery.driver.not_found_in_commerce')
      );
    if (!driver.isActive)
      throw new BadRequestException(this.i18n.t('delivery.driver.not_active'));
    await this.assertDriverAssignable(driverId);

    // Reasignar al mismo repartidor no hace nada: antes devolvía una entrega ya
    // en camino a «asignada» y reiniciaba su seguimiento.
    if (current.driverId === driverId) {
      return this.prisma.delivery.findUniqueOrThrow({
        where: { id: deliveryId },
        include: {
          driver: {
            select: {
              id: true,
              name: true,
              vehicleType: true,
              vehicleModel: true,
              phone: true,
              status: true,
            },
          },
        },
      });
    }

    // Reasignando, el repartidor anterior queda libre.
    const previousDriverId = current.driverId;

    // Compuerta atómica: solo asigna quien ve el estado que leyó. Si otra
    // petición la cerró o cambió mientras tanto, no la «resucita».
    const claimed = await this.prisma.delivery.updateMany({
      where: { id: deliveryId, status: current.status },
      data: { driverId, status: DeliveryStatus.ASSIGNED },
    });
    if (claimed.count !== 1) {
      throw new ConflictException(
        'La entrega cambió mientras la asignabas. Recárgala e inténtalo de nuevo.'
      );
    }
    const [delivery] = await Promise.all([
      this.prisma.delivery.findUniqueOrThrow({
        where: { id: deliveryId },
        include: {
          driver: {
            select: {
              id: true,
              name: true,
              vehicleType: true,
              vehicleModel: true,
              phone: true,
              status: true,
            },
          },
        },
      }),
      this.prisma.driver.update({
        where: { id: driverId },
        data: { status: DriverStatus.ON_DELIVERY },
      }),
    ]);
    if (previousDriverId) {
      await this.releaseDriver(previousDriverId, deliveryId);
      void this.prisma.driver
        .findUnique({
          where: { id: previousDriverId },
          select: { userId: true },
        })
        .then(async (previous) => {
          if (!previous?.userId) return;
          const commerce = await this.prisma.commerce.findUnique({
            where: { id: commerceId },
            select: { name: true },
          });
          await this.notifications.notifyDriverUnassigned(previous.userId, {
            orderNumber: delivery.orderNumber,
            commerceName: commerce?.name ?? 'el comercio',
          });
        })
        .catch(() => null);
    }

    const trackingActive = await this.tracking.syncTrackingActive(
      deliveryId,
      DeliveryStatus.ASSIGNED
    );
    this.trackingGateway.emitStatusUpdate(
      deliveryId,
      DeliveryStatus.ASSIGNED,
      trackingActive
    );
    this.notifyAssignment(delivery, driverId, commerceId);

    return delivery;
  }

  // ─── Foto de prueba de entrega ────────────────────────────────────────────

  /**
   * El repartidor asignado adjunta (o reemplaza) la foto de la entrega, desde
   * que la tiene hasta que se entrega. Una cancelada o fallida no la admite.
   */
  async uploadProof(
    userId: string,
    deliveryId: string,
    file: { mimetype: string; buffer: Buffer }
  ) {
    const ext = PROOF_EXTENSIONS[file.mimetype];
    if (!ext) {
      throw new BadRequestException(
        'Solo se permiten imágenes (jpeg, png, webp)'
      );
    }
    const driver = await this.prisma.driver.findUnique({ where: { userId } });
    const delivery = await this.prisma.delivery.findUnique({
      where: { id: deliveryId },
      select: { id: true, driverId: true, status: true, proofPhoto: true },
    });
    if (!delivery || !driver || delivery.driverId !== driver.id) {
      throw new NotFoundException('Entrega no encontrada');
    }
    const allowed: DeliveryStatus[] = [
      ...DeliveryService.ACTIVE_STATUSES,
      DeliveryStatus.DELIVERED,
    ];
    if (!allowed.includes(delivery.status)) {
      throw new BadRequestException('Esta entrega ya no admite foto de prueba');
    }

    ensureProofDir();
    const filename = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
    await fsp.writeFile(join(PROOF_DIR, filename), file.buffer);
    try {
      await this.prisma.delivery.update({
        where: { id: deliveryId },
        data: { proofPhoto: filename },
      });
    } catch (e) {
      await deleteProofFile(filename);
      throw e;
    }
    await deleteProofFile(delivery.proofPhoto);
    return { hasProof: true };
  }

  // ─── El repartidor toma entregas pendientes ───────────────────────────────

  /** Máximo de repartidores avisados por entrega nueva. */
  private static readonly MAX_DRIVERS_NOTIFIED = 20;
  private static readonly MAX_CLAIMABLE_LISTED = 20;

  /**
   * Avisa a los repartidores del comercio que estén libres y verificados que
   * hay una entrega por tomar. Nunca lanza: un fallo de avisos no tumba la
   * creación de la entrega.
   */
  private notifyAvailableDrivers(
    delivery: {
      id: string;
      orderNumber: string;
      deliveryAddress: string;
      deliveryFee: unknown;
    },
    commerceId: string
  ) {
    void (async () => {
      const [drivers, commerce] = await Promise.all([
        this.prisma.driver.findMany({
          where: {
            commerceId,
            isActive: true,
            status: DriverStatus.AVAILABLE,
            userId: { not: null },
            user: { is: { kycStatus: KycStatus.APPROVED } },
          },
          select: { userId: true },
          take: DeliveryService.MAX_DRIVERS_NOTIFIED,
        }),
        this.prisma.commerce.findUnique({
          where: { id: commerceId },
          select: { name: true },
        }),
      ]);
      await Promise.allSettled(
        drivers.map((d) =>
          this.notifications.notifyDeliveryAvailable(d.userId as string, {
            deliveryId: delivery.id,
            orderNumber: delivery.orderNumber,
            commerceName: commerce?.name ?? 'el comercio',
            address: delivery.deliveryAddress,
            fee: Number(delivery.deliveryFee ?? 0),
          })
        )
      );
    })().catch(() => null);
  }

  /** El Driver de esta cuenta, listo para tomar entregas (si no, dice por qué). */
  private async driverForClaiming(userId: string) {
    const driver = await this.prisma.driver.findUnique({ where: { userId } });
    if (!driver) {
      throw new ForbiddenException(
        'Tu cuenta no está vinculada como repartidor de un comercio'
      );
    }
    if (!driver.isActive) {
      throw new BadRequestException(this.i18n.t('delivery.driver.not_active'));
    }
    await this.assertDriverAssignable(driver.id);
    return driver;
  }

  /**
   * Entregas de su comercio que nadie ha tomado. Solo lo necesario para decidir
   * (zona, tarifa): el nombre y teléfono del cliente se ven al tomarla.
   */
  async listClaimable(userId: string) {
    const driver = await this.driverForClaiming(userId);
    const rows = await this.prisma.delivery.findMany({
      where: {
        commerceId: driver.commerceId,
        status: DeliveryStatus.PENDING,
        driverId: null,
      },
      orderBy: { createdAt: 'asc' },
      take: DeliveryService.MAX_CLAIMABLE_LISTED,
      select: {
        id: true,
        orderNumber: true,
        deliveryAddress: true,
        deliveryFee: true,
        estimatedTime: true,
        createdAt: true,
        commerce: { select: { name: true } },
      },
    });
    return {
      data: rows.map(({ commerce, ...r }) => ({
        ...r,
        commerceName: commerce.name,
      })),
    };
  }

  /**
   * El repartidor toma una entrega pendiente de su comercio (sin esperar a que
   * el comercio se la asigne). Una a la vez: con una en curso o fuera de
   * servicio no puede tomar otra, para que nadie acapare. La toma es atómica:
   * si dos la piden a la vez, solo una gana.
   */
  async claimDelivery(userId: string, deliveryId: string) {
    const driver = await this.driverForClaiming(userId);
    if (driver.status !== DriverStatus.AVAILABLE) {
      throw new BadRequestException(
        driver.status === DriverStatus.ON_DELIVERY
          ? 'Termina tu entrega en curso antes de tomar otra'
          : 'Ponte disponible para poder tomar entregas'
      );
    }

    const claimed = await this.prisma.delivery.updateMany({
      where: {
        id: deliveryId,
        commerceId: driver.commerceId,
        status: DeliveryStatus.PENDING,
        driverId: null,
      },
      data: { driverId: driver.id, status: DeliveryStatus.ASSIGNED },
    });
    if (claimed.count !== 1) {
      throw new ConflictException(
        'Otro repartidor ya tomó esta entrega o ya no está disponible'
      );
    }
    await this.prisma.driver.update({
      where: { id: driver.id },
      data: { status: DriverStatus.ON_DELIVERY },
    });

    const delivery = await this.prisma.delivery.findUniqueOrThrow({
      where: { id: deliveryId },
      include: {
        driver: {
          select: {
            id: true,
            name: true,
            vehicleType: true,
            vehicleModel: true,
            phone: true,
            status: true,
          },
        },
      },
    });
    const trackingActive = await this.tracking.syncTrackingActive(
      deliveryId,
      DeliveryStatus.ASSIGNED
    );
    this.trackingGateway.emitStatusUpdate(
      deliveryId,
      DeliveryStatus.ASSIGNED,
      trackingActive
    );
    // Al comercio y al cliente; al repartidor no (la tomó él).
    this.notifications
      .notifyDeliveryStatusChange(
        delivery.commerceId,
        delivery.orderNumber,
        DeliveryStatus.ASSIGNED
      )
      .catch(() => null);
    this.notifyAssignment(delivery, driver.id, delivery.commerceId, false);
    return delivery;
  }
}
