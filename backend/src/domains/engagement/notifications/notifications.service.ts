import { appConfig } from '../../../config/app-config';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationType, Prisma } from '@prisma/client';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { RegisterDeviceTokenDto } from './dto/register-device-token.dto';
import { NotificationsGateway } from './notifications.gateway';
import { MailService } from '../mail/mail.service';
import { PushService } from './push.service';
import { TelegramService } from '../telegram/telegram.service';

// Notificaciones que además se mandan por email: las que exigen una acción
// de la otra parte (sin push real, la app cerrada no se entera).
// push:false deja el aviso solo en la bandeja (avisos informativos y
// frecuentes que no deben vibrar el teléfono).
// `telegram`: copia solo por Telegram (sin correo), para avisos que piden
// acción y no justifican un email (reservas de lote, envíos disponibles).
type NotifyOptions = { email?: boolean; push?: boolean; telegram?: boolean };

export type NotificationChannel = 'push' | 'email' | 'telegram';
export type NotificationPreferences = {
  channels: Record<NotificationChannel, boolean>;
  muted: NotificationType[];
};

// SYSTEM trae avisos de la cuenta (suspensión, seguridad): no se silencia.
const UNMUTABLE: NotificationType[] = [NotificationType.SYSTEM];

/** Normaliza lo guardado en ProfileSettings.notificationPrefs. */
export function normalizeNotificationPrefs(
  raw: Prisma.JsonValue | null | undefined
): NotificationPreferences {
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, any>)
      : {};
  const ch =
    obj.channels && typeof obj.channels === 'object' ? obj.channels : {};
  const valid = new Set(Object.values(NotificationType));
  return {
    channels: {
      push: ch.push !== false,
      email: ch.email !== false,
      telegram: ch.telegram !== false,
    },
    muted: Array.isArray(obj.muted)
      ? [...new Set(obj.muted as NotificationType[])].filter(
          (t) => valid.has(t) && !UNMUTABLE.includes(t)
        )
      : [],
  };
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: NotificationsGateway,
    private readonly mail: MailService,
    private readonly push: PushService,
    private readonly telegram: TelegramService
  ) {}

  // ── Create & broadcast ────────────────────────────────────────────────────
  async create(commerceId: string, dto: CreateNotificationDto) {
    const notification = await this.prisma.notification.create({
      data: {
        commerceId,
        type: dto.type,
        title: dto.title,
        message: dto.message,
        icon: dto.icon ?? this.defaultIcon(dto.type),
        color: dto.color ?? this.defaultColor(dto.type),
        link: dto.link,
        metadata: dto.metadata ?? undefined,
      },
    });

    // Broadcast to all sockets subscribed to this commerce
    this.gateway.broadcast(commerceId, notification);

    // Commerce.userId is the commerce owner — push goes to their devices
    const commerce = await this.prisma.commerce.findUnique({
      where: { id: commerceId },
      select: { userId: true },
    });
    if (commerce) {
      const prefs = await this.getPreferences(commerce.userId);
      if (this.allows(prefs, 'push', dto.type)) {
        await this.sendPush(commerce.userId, notification);
      }
      // Pedidos nuevos también por Telegram, si el dueño lo vinculó: con mala
      // señal o la app cerrada, el push puede no llegar.
      if (
        dto.type === NotificationType.ORDER &&
        this.allows(prefs, 'telegram', dto.type)
      ) {
        this.sendTelegramCopy(commerce.userId, dto);
      }
    }

    return notification;
  }

  async createForUser(
    userId: string,
    dto: CreateNotificationDto,
    options: NotifyOptions = {}
  ) {
    const notification = await this.prisma.notification.create({
      data: {
        userId,
        type: dto.type,
        title: dto.title,
        message: dto.message,
        icon: dto.icon ?? this.defaultIcon(dto.type),
        color: dto.color ?? this.defaultColor(dto.type),
        link: dto.link,
        metadata: dto.metadata ?? undefined,
      },
    });
    this.gateway.broadcastToUser(userId, notification);
    // La bandeja siempre guarda el aviso; push, correo y Telegram respetan
    // las preferencias del usuario.
    const prefs = await this.getPreferences(userId);
    if (options.push !== false && this.allows(prefs, 'push', dto.type)) {
      await this.sendPush(userId, notification);
    }
    // Sin await: el SMTP no debe frenar la operación que notifica.
    if (options.email && this.allows(prefs, 'email', dto.type)) {
      this.sendEmailCopy(userId, dto).catch(() => {});
    }
    // Mismos avisos (los que piden acción) por Telegram, si está vinculado.
    if (
      (options.email || options.telegram) &&
      this.allows(prefs, 'telegram', dto.type)
    ) {
      this.sendTelegramCopy(userId, dto);
    }
    return notification;
  }

  // ── Preferencias de avisos ────────────────────────────────────────────────
  async getPreferences(userId: string): Promise<NotificationPreferences> {
    const settings = await this.prisma.profileSettings.findUnique({
      where: { userId },
      select: { notificationPrefs: true },
    });
    return normalizeNotificationPrefs(settings?.notificationPrefs);
  }

  private allows(
    prefs: NotificationPreferences,
    channel: NotificationChannel,
    type?: NotificationType
  ) {
    if (!prefs.channels[channel]) return false;
    return !type || !prefs.muted.includes(type);
  }

  /** Preferencias + estado de cada canal, para la pantalla de ajustes. */
  async getPreferencesView(userId: string) {
    const [prefs, user, devices] = await Promise.all([
      this.getPreferences(userId),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { telegramChatId: true, emailVerified: true },
      }),
      this.prisma.deviceToken.count({ where: { userId } }),
    ]);
    return {
      ...prefs,
      status: {
        // Sin bot configurado en el servidor Telegram no es una opción.
        telegramAvailable: Boolean(this.telegram.getBotUsername()),
        telegramLinked: Boolean(user?.telegramChatId),
        emailVerified: Boolean(user?.emailVerified),
        pushDevices: devices,
      },
      unmutable: UNMUTABLE,
    };
  }

  async updatePreferences(
    userId: string,
    dto: {
      channels?: Partial<Record<NotificationChannel, boolean>>;
      muted?: NotificationType[];
    }
  ) {
    const current = await this.getPreferences(userId);
    const next = normalizeNotificationPrefs({
      channels: { ...current.channels, ...(dto.channels ?? {}) },
      muted: dto.muted ?? current.muted,
    } as unknown as Prisma.JsonValue);
    await this.prisma.profileSettings.upsert({
      where: { userId },
      create: { userId, notificationPrefs: next },
      update: { notificationPrefs: next },
    });
    return this.getPreferencesView(userId);
  }

  private sendTelegramCopy(userId: string, dto: CreateNotificationDto) {
    const escape = (v: string) =>
      v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    // Avisos de entregas: con el enlace (seguimiento o «Mis entregas») para
    // abrirlo desde el chat.
    const meta = (dto.metadata ?? {}) as Record<string, unknown>;
    const link =
      (dto.type === NotificationType.DELIVERY ||
        meta.favoritePriceDrop ||
        meta.reorderReminder ||
        meta.debtDueSoon) &&
      dto.link?.startsWith('/')
        ? `\n${escape(appConfig.frontendUrl())}${escape(dto.link)}`
        : '';
    const text = `<b>${escape(dto.title)}</b>\n${escape(dto.message)}${link}`;
    // Sin await: Telegram no debe frenar la operación que notifica.
    this.telegram.notifyUser(userId, text).catch(() => {});
  }

  private async sendEmailCopy(userId: string, dto: CreateNotificationDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, firstName: true, isActive: true },
    });
    // Cuentas desactivadas o eliminadas (email anonimizado *.invalid): nada.
    if (!user || !user.isActive || user.email.endsWith('.invalid')) return;
    await this.mail.sendNotificationEmail(
      user.email,
      user.firstName,
      dto.title,
      dto.message,
      dto.link
    );
  }

  async notifyNewServiceInquiry(
    providerId: string,
    serviceName: string,
    inquiryId: string
  ) {
    return this.createForUser(
      providerId,
      {
        type: NotificationType.SERVICE_REQUEST,
        title: 'Nueva consulta sobre tu servicio',
        message: `Recibiste una consulta preliminar sobre "${serviceName}".`,
        link: '/service-requests?view=inquiries&as=provider',
        metadata: { inquiryId },
      },
      { email: true }
    );
  }

  async notifyServiceInquiryResponded(
    requesterId: string,
    serviceName: string,
    inquiryId: string
  ) {
    return this.createForUser(requesterId, {
      type: NotificationType.SERVICE_REQUEST,
      title: 'Respondieron tu consulta',
      message: `El prestador respondió tu consulta sobre "${serviceName}".`,
      link: '/service-requests?view=inquiries&as=client',
      metadata: { inquiryId },
    });
  }

  async notifyServiceInquiryClosed(
    recipientId: string,
    serviceName: string,
    inquiryId: string,
    status: 'CLOSED' | 'CANCELLED',
    reason?: string | null
  ) {
    const cancelled = status === 'CANCELLED';
    const why = reason?.trim() ? ` Motivo: ${reason.trim()}` : '';
    return this.createForUser(recipientId, {
      type: NotificationType.SERVICE_REQUEST,
      title: cancelled ? 'Consulta cancelada' : 'Consulta cerrada',
      message: cancelled
        ? `La consulta sobre "${serviceName}" fue cancelada.${why}`
        : `La consulta sobre "${serviceName}" fue cerrada.${why}`,
      link: '/service-requests?view=inquiries',
      metadata: { inquiryId, status },
    });
  }

  async notifyNewServiceRequest(
    providerId: string,
    clientName: string,
    serviceName: string
  ) {
    return this.createForUser(
      providerId,
      {
        type: NotificationType.ORDER,
        title: '📋 Nueva solicitud de servicio',
        message: `${clientName} solicitó "${serviceName}"`,
        link: '/service-requests',
        metadata: { clientName, serviceName },
      },
      { email: true }
    );
  }

  async notifyNewServiceRequestMessage(
    recipientId: string,
    senderName: string,
    serviceName: string,
    serviceRequestId: string
  ) {
    return this.createForUser(recipientId, {
      type: NotificationType.ORDER,
      title: '💬 Nuevo mensaje',
      message: `${senderName} te escribió sobre "${serviceName}"`,
      link: `/service-requests?open=${serviceRequestId}`,
      metadata: { senderName, serviceName, serviceRequestId },
    });
  }

  async notifyServiceRequestStatusChanged(
    clientId: string,
    providerName: string,
    serviceName: string,
    status:
      | 'SEEN'
      | 'CONTACTED'
      | 'CLOSED'
      | 'SCHEDULED'
      | 'PREPARING'
      | 'ON_THE_WAY'
      | 'IN_PROGRESS'
      | 'PAUSED'
      | 'AWAITING_DELIVERY'
      | 'COMPLETION_PENDING',
    reason?: string | null
  ) {
    const STATUS_COPY: Record<
      typeof status,
      { icon: string; title: string; message: string }
    > = {
      SEEN: {
        icon: '👀',
        title: 'Tu solicitud fue vista',
        message: `${providerName} vio tu solicitud de "${serviceName}" y pronto se pondrá en contacto.`,
      },
      CONTACTED: {
        icon: '📞',
        title: '¡Te van a contactar!',
        message: `${providerName} marcó tu solicitud de "${serviceName}" como contactada.`,
      },
      CLOSED: {
        icon: '✅',
        title: 'Solicitud cerrada',
        message: `Tu solicitud de "${serviceName}" con ${providerName} fue marcada como cerrada.`,
      },
      SCHEDULED: {
        icon: '📅',
        title: 'Servicio programado',
        message: `${providerName} programó el servicio "${serviceName}".`,
      },
      PREPARING: {
        icon: '🧰',
        title: 'Preparando el servicio',
        message: `${providerName} comenzó a preparar "${serviceName}".`,
      },
      ON_THE_WAY: {
        icon: '🚗',
        title: 'Prestador en camino',
        message: `${providerName} indicó que está en camino para "${serviceName}".`,
      },
      IN_PROGRESS: {
        icon: '🔧',
        title: 'Servicio en progreso',
        message: `${providerName} comenzó el trabajo de "${serviceName}".`,
      },
      PAUSED: {
        icon: '⏸️',
        title: 'Servicio pausado',
        message: `${providerName} pausó temporalmente "${serviceName}".`,
      },
      AWAITING_DELIVERY: {
        icon: '📦',
        title: 'Pendiente de entrega',
        message: `${providerName} indicó que "${serviceName}" está pendiente de entrega.`,
      },
      COMPLETION_PENDING: {
        icon: '⌛',
        title: 'Finalización pendiente',
        message: `${providerName} actualizó la finalización de "${serviceName}".`,
      },
    };
    const copy = STATUS_COPY[status];
    return this.createForUser(
      clientId,
      {
        type: NotificationType.ORDER,
        title: `${copy.icon} ${copy.title}`,
        message: reason?.trim()
          ? `${copy.message} Motivo: ${reason.trim()}`
          : copy.message,
        link: '/service-requests?as=client',
        metadata: { providerName, serviceName, status },
      },
      { email: true }
    );
  }

  async notifyServiceRequestEtaChanged(
    clientId: string,
    providerName: string,
    serviceName: string,
    estimatedStartAt: Date | null,
    estimatedCompletionAt: Date | null
  ) {
    return this.createForUser(
      clientId,
      {
        type: NotificationType.ORDER,
        title: '🕒 Actualización del horario del servicio',
        message: `${providerName} actualizó el horario estimado de "${serviceName}". Revisa el detalle de la solicitud para consultar las nuevas fechas.`,
        link: '/service-requests',
        metadata: {
          serviceName,
          estimatedStartAt: estimatedStartAt?.toISOString() ?? null,
          estimatedCompletionAt: estimatedCompletionAt?.toISOString() ?? null,
        },
      },
      { email: false }
    );
  }

  async notifyServiceRequestRequesterCompleted(
    providerId: string,
    clientName: string,
    serviceName: string,
    serviceRequestId: string
  ) {
    return this.createForUser(
      providerId,
      {
        type: NotificationType.ORDER,
        title: '✅ El cliente confirmó la recepción',
        message: `${clientName} confirmó que recibió el servicio "${serviceName}". Declara la finalización desde el detalle de la solicitud para cerrar el servicio.`,
        link: `/service-requests/${serviceRequestId}`,
        metadata: { serviceRequestId, serviceName },
      },
      { email: false }
    );
  }

  async notifyServiceRequestProviderCompleted(
    clientId: string,
    providerName: string,
    serviceName: string,
    serviceRequestId: string,
    hoursToRespond: number
  ) {
    return this.createForUser(
      clientId,
      {
        type: NotificationType.ORDER,
        title: '🏁 Trabajo terminado: confírmalo',
        message: `${providerName} marcó "${serviceName}" como terminado. Confírmalo o reporta un problema en las próximas ${hoursToRespond} horas; si no respondes, se cerrará automáticamente.`,
        link: `/service-requests?open=${serviceRequestId}`,
        metadata: { providerName, serviceName, serviceRequestId },
      },
      { email: true }
    );
  }

  async notifyServiceRequestAutoClosed(
    providerId: string,
    clientId: string | null,
    serviceName: string
  ) {
    const dto = {
      type: NotificationType.ORDER,
      title: '✅ Solicitud cerrada automáticamente',
      message: `"${serviceName}" se cerró porque el cliente no respondió a tiempo después de que el trabajo se marcó como terminado.`,
      link: '/service-requests',
      metadata: { serviceName },
    };
    await this.createForUser(providerId, dto);
    if (clientId) await this.createForUser(clientId, dto);
  }

  async notifyGuaranteeExpired(
    providerId: string,
    clientId: string | null,
    serviceName: string,
    kind: 'request' | 'increase'
  ) {
    const dto =
      kind === 'request'
        ? {
            type: NotificationType.ORDER,
            title: '⌛ Solicitud cancelada: garantía sin pagar',
            message: `La garantía de Pago Protegido de "${serviceName}" no se pagó a tiempo, así que la solicitud se canceló.`,
            link: '/service-requests',
            metadata: { serviceName, kind },
          }
        : {
            type: NotificationType.ORDER,
            title: '⌛ Aumento de precio vencido',
            message: `El aumento aprobado para "${serviceName}" no se pagó a tiempo y quedó sin efecto. La solicitud sigue con el precio y la garantía originales.`,
            link: '/service-requests',
            metadata: { serviceName, kind },
          };
    await this.createForUser(providerId, dto, { email: true });
    if (clientId) await this.createForUser(clientId, dto, { email: true });
  }

  async notifyServiceRequestCancelled(
    providerId: string,
    clientName: string,
    serviceName: string,
    reason?: string | null
  ) {
    return this.createForUser(
      providerId,
      {
        type: NotificationType.ORDER,
        title: '🚫 Solicitud cancelada',
        message: `${clientName} canceló su solicitud de "${serviceName}"${reason?.trim() ? `. Motivo: ${reason.trim()}` : ''}`,
        link: '/service-requests',
        metadata: { clientName, serviceName },
      },
      { email: true }
    );
  }

  async notifyServiceRequestCancelledByProvider(
    clientId: string,
    providerName: string,
    serviceName: string,
    reason?: string | null
  ) {
    return this.createForUser(
      clientId,
      {
        type: NotificationType.ORDER,
        title: '🚫 Solicitud cancelada por el proveedor',
        message: `${providerName} canceló tu solicitud de "${serviceName}".${reason?.trim() ? ` Motivo: ${reason.trim()}.` : ''} Puedes buscar otro proveedor.`,
        link: '/service-requests?as=client',
        metadata: { providerName, serviceName },
      },
      { email: true }
    );
  }

  async notifyServiceRequestExpired(
    providerId: string,
    clientId: string | null,
    serviceName: string,
    days: number
  ) {
    const dto = {
      type: NotificationType.ORDER,
      title: '⌛ Solicitud vencida',
      message: `"${serviceName}" se canceló porque llevaba más de ${days} días sin avances.`,
      link: '/service-requests',
      metadata: { serviceName, days },
    };
    await this.createForUser(providerId, dto);
    if (clientId) await this.createForUser(clientId, dto);
  }

  // Standalone en vez de una variante más de notifyServiceRequestStatusChanged: a diferencia
  // de SEEN/CONTACTED (que son avances del mismo trato), REJECTED es una salida negativa —
  // el cliente necesita buscar otro proveedor, no solo "enterarse de un avance".
  async notifyServiceRequestRejected(
    clientId: string,
    providerName: string,
    serviceName: string,
    reason?: string | null
  ) {
    return this.createForUser(
      clientId,
      {
        type: NotificationType.ORDER,
        title: '❌ Solicitud rechazada',
        message: `${providerName} no podrá atender tu solicitud de "${serviceName}".${reason?.trim() ? ` Motivo: ${reason.trim()}.` : ''} Puedes buscar otro proveedor.`,
        link: '/service-requests',
        metadata: { providerName, serviceName },
      },
      { email: true }
    );
  }

  async notifyServiceRequestNoResponse(
    clientId: string,
    providerName: string,
    serviceName: string
  ) {
    return this.createForUser(clientId, {
      type: NotificationType.ORDER,
      title: '⏳ Sin respuesta aún',
      message: `${providerName} no ha respondido tu solicitud de "${serviceName}". Puedes seguir esperando o buscar otro proveedor.`,
      link: '/service-requests',
      metadata: { providerName, serviceName },
    });
  }

  async notifyServiceRequestAtRisk(
    providerId: string,
    clientName: string,
    serviceName: string
  ) {
    return this.createForUser(providerId, {
      type: NotificationType.ORDER,
      title: '⚠️ Estás por perder este trato',
      message: `${clientName} lleva más de 24h esperando respuesta sobre "${serviceName}". Respóndele antes de que busque otro proveedor.`,
      link: '/service-requests',
      metadata: { clientName, serviceName },
    });
  }

  // Consulta que lleva un día sin respuesta: avisa al prestador una sola vez.
  async notifyServiceInquiryUnanswered(
    providerId: string,
    serviceName: string,
    inquiryId: string
  ) {
    return this.createForUser(providerId, {
      type: NotificationType.SERVICE_REQUEST,
      title: '⏳ Consulta sin responder',
      message: `Alguien lleva más de un día esperando tu respuesta sobre "${serviceName}". Responder rápido mejora tus contrataciones.`,
      link: '/service-requests?view=inquiries&as=provider',
      metadata: { inquiryId },
    });
  }

  // La consulta se cerró sola por falta de respuesta: el cliente puede pedirla a otro.
  async notifyServiceInquiryExpired(
    clientId: string,
    serviceName: string,
    inquiryId: string
  ) {
    return this.createForUser(clientId, {
      type: NotificationType.SERVICE_REQUEST,
      title: 'Consulta sin respuesta',
      message: `El prestador no respondió tu consulta sobre "${serviceName}" y se cerró. Puedes consultar a otro prestador.`,
      link: '/search?tab=servicios',
      metadata: { inquiryId },
    });
  }

  // El catálogo lleva días sin tocarse: la disponibilidad que ven los clientes puede ser vieja.
  static readonly CATALOG_STALE_TITLE = '🕒 Actualiza tu disponibilidad';
  async notifyCatalogStale(ownerId: string, storeName: string, days: number) {
    return this.createForUser(
      ownerId,
      {
        type: NotificationType.INVENTORY,
        title: NotificationsService.CATALOG_STALE_TITLE,
        message: `Hace ${days} días que no actualizas el catálogo de ${storeName}. Confirma qué tienes hoy para que tus clientes no pidan lo que no hay.`,
        link: '/inventory',
        metadata: { storeName, days },
      },
      { push: false }
    );
  }

  // Fiados vencidos: el comercio tiene clientes a quienes cobrar.
  static readonly FIADO_OVERDUE_TITLE = '💸 Tienes fiados vencidos';
  async notifyFiadoOverdue(
    ownerId: string,
    customers: number,
    totalUsd: number
  ) {
    const who = customers === 1 ? '1 cliente' : `${customers} clientes`;
    return this.createForUser(
      ownerId,
      {
        type: NotificationType.ACTIVITY,
        title: NotificationsService.FIADO_OVERDUE_TITLE,
        message: `${who} con fiado vencido, en total $${totalUsd.toFixed(2)}. Mándales un recordatorio amable desde Cuentas por cobrar.`,
        link: '/accounts',
        metadata: { customers, totalUsd },
      },
      { push: false }
    );
  }

  // A quien le fiaron: su cuenta vence pronto (recordatorio amable, sin presión).
  static readonly DEBT_DUE_TITLE = '🗓️ Tu fiado vence pronto';
  async notifyDebtDueSoon(
    userId: string,
    info: { count: number; totalUsd: number; stores: string[] }
  ) {
    const where =
      info.stores.length === 1
        ? info.stores[0]
        : `${info.stores.length} comercios`;
    return this.createForUser(
      userId,
      {
        type: NotificationType.ACTIVITY,
        title: NotificationsService.DEBT_DUE_TITLE,
        message: `Tienes ${info.count === 1 ? 'una cuenta' : `${info.count} cuentas`} con ${where} que vence${info.count === 1 ? '' : 'n'} en los próximos días (en total $${info.totalUsd.toFixed(2)}). Revisa tu libreta para llegar al día.`,
        link: '/my-ledger',
        metadata: { debtDueSoon: true },
      },
      { push: false, telegram: true }
    );
  }

  // Segundo aviso, unos días después del cierre, para quien aún no calificó.
  async notifyReviewReminderFollowUp(
    clientId: string,
    providerName: string,
    providerUsername?: string | null
  ) {
    return this.createForUser(clientId, {
      type: NotificationType.REVIEW,
      title: '⭐ Tu opinión ayuda a otros',
      message: `¿Cómo te fue con ${providerName}? Calificarlo toma un minuto y ayuda a otros clientes a elegir.`,
      link: providerUsername ? `/p/${providerUsername}?review=1` : undefined,
      metadata: { providerName, followUp: true },
    });
  }

  async notifyReviewReminder(
    clientId: string,
    providerName: string,
    providerUsername?: string | null
  ) {
    return this.createForUser(clientId, {
      type: NotificationType.REVIEW,
      title: '⭐ ¿Cómo te fue?',
      message: `Tu trato con ${providerName} fue cerrado. Cuéntale a otros cómo te fue dejando una reseña.`,
      link: providerUsername ? `/p/${providerUsername}?review=1` : undefined,
      metadata: { providerName },
    });
  }

  async notifyProposedCategoryReviewed(
    proposerId: string,
    categoryName: string,
    status: 'APPROVED' | 'REJECTED'
  ) {
    const isApproved = status === 'APPROVED';
    return this.createForUser(proposerId, {
      type: NotificationType.SYSTEM,
      title: isApproved ? '✅ Categoría aprobada' : '❌ Categoría rechazada',
      message: isApproved
        ? `Tu categoría "${categoryName}" fue aprobada y ya aparece en los filtros de búsqueda`
        : `Tu categoría "${categoryName}" fue rechazada`,
      link: '/search',
      metadata: { categoryName, status },
    });
  }

  async notifyRideAccepted(passengerId: string, driverName: string) {
    return this.createForUser(
      passengerId,
      {
        type: NotificationType.ORDER,
        title: '🚗 Conductor asignado',
        message: `${driverName} aceptó tu corrida y va en camino.`,
        link: '/rides',
        metadata: { driverName },
      },
      { email: true }
    );
  }

  async notifyRideCancelledByOther(
    recipientId: string,
    who: string,
    reason: string | null,
    requeued: boolean
  ) {
    return this.createForUser(
      recipientId,
      {
        type: NotificationType.SYSTEM,
        title: requeued
          ? '🔄 Tu conductor canceló: buscamos otro'
          : '🚫 Corrida cancelada',
        message: requeued
          ? `${who} canceló${reason ? ` ("${reason}")` : ''}. Tu solicitud volvió a estar disponible para otros conductores.`
          : `${who} canceló la corrida${reason ? `: "${reason}"` : '.'}`,
        link: '/rides',
        metadata: { reason, requeued },
      },
      { email: true }
    );
  }

  async notifyRideDriverProfileReviewed(
    userId: string,
    status: 'APPROVED' | 'REJECTED',
    reason?: string
  ) {
    return this.createForUser(
      userId,
      {
        type: NotificationType.SYSTEM,
        title:
          status === 'APPROVED'
            ? '🚗 ¡Ya puedes aceptar corridas!'
            : '❌ Perfil de conductor rechazado',
        message:
          status === 'APPROVED'
            ? 'Aprobamos tu vehículo y licencia. Ya puedes aceptar corridas y envíos.'
            : `No aprobamos tu perfil de conductor: ${reason}. Corrige los datos y envíalo de nuevo.`,
        link: '/rides',
        metadata: { status, reason },
      },
      { email: true }
    );
  }

  async notifyRideStatusChanged(
    passengerId: string,
    driverName: string,
    status: 'IN_PROGRESS' | 'COMPLETED'
  ) {
    const STATUS_COPY: Record<
      typeof status,
      { icon: string; title: string; message: string }
    > = {
      IN_PROGRESS: {
        icon: '🏍️',
        title: 'Tu corrida comenzó',
        message: `${driverName} inició el viaje.`,
      },
      COMPLETED: {
        icon: '✅',
        title: 'Corrida completada',
        message: `Tu corrida con ${driverName} finalizó.`,
      },
    };
    const copy = STATUS_COPY[status];
    return this.createForUser(passengerId, {
      type: NotificationType.ORDER,
      title: `${copy.icon} ${copy.title}`,
      message: copy.message,
      link: '/rides',
      metadata: { driverName, status },
    });
  }

  async notifyNewJobApplication(
    employerId: string,
    applicantName: string,
    jobTitle: string
  ) {
    return this.createForUser(employerId, {
      type: NotificationType.ORDER,
      title: '📩 Nueva aplicación',
      message: `${applicantName} aplicó a "${jobTitle}"`,
      link: '/jobs',
      metadata: { applicantName, jobTitle },
    });
  }

  async notifyJobApplicationStatusChanged(
    applicantId: string,
    employerName: string,
    jobTitle: string,
    status: 'ACCEPTED' | 'REJECTED'
  ) {
    const isAccepted = status === 'ACCEPTED';
    return this.createForUser(applicantId, {
      type: NotificationType.ORDER,
      title: isAccepted
        ? '🎉 ¡Fuiste aceptado!'
        : '📋 Actualización de tu aplicación',
      message: isAccepted
        ? `${employerName} aceptó tu aplicación a "${jobTitle}"`
        : `${employerName} no continuará con tu aplicación a "${jobTitle}"`,
      link: '/jobs',
      metadata: { employerName, jobTitle, status },
    });
  }

  // ── Convenience factory methods ───────────────────────────────────────────
  async notifyNewOrder(commerceId: string, orderNumber: string, total: number) {
    return this.create(commerceId, {
      type: NotificationType.ORDER,
      title: `Nuevo pedido ${orderNumber}`,
      message: `Se recibió un nuevo pedido por $${total.toFixed(2)}`,
      link: '/orders',
      metadata: { orderNumber, total },
    });
  }

  async notifyOrderStatusChange(
    commerceId: string,
    orderNumber: string,
    status: string
  ) {
    const labels: Record<string, string> = {
      CONFIRMED: 'fue confirmado',
      PREPARING: 'está en preparación',
      READY: 'está listo para entregar',
      OUT_FOR_DELIVERY: 'salió para entrega',
      DELIVERED: 'fue entregado',
      CANCELLED: 'fue cancelado',
    };
    const label = labels[status] ?? status.toLowerCase();
    return this.create(commerceId, {
      type: NotificationType.ORDER,
      title: `Pedido ${orderNumber}`,
      message: `El pedido ${orderNumber} ${label}`,
      color:
        status === 'CANCELLED'
          ? 'red'
          : status === 'DELIVERED'
            ? 'green'
            : 'blue',
      link: '/orders',
      metadata: { orderNumber, status },
    });
  }

  async notifyDeliveryStatusChange(
    commerceId: string,
    orderNumber: string,
    status: string
  ) {
    const labels: Record<string, string> = {
      ASSIGNED: 'fue asignado a un repartidor',
      PICKING_UP: 'está siendo recogido',
      IN_TRANSIT: 'está en camino',
      DELIVERED: 'fue entregado',
      CANCELLED: 'fue cancelado',
      FAILED: 'falló en la entrega',
    };
    const label = labels[status] ?? status.toLowerCase();
    return this.create(commerceId, {
      type: NotificationType.DELIVERY,
      title: `Delivery ${orderNumber}`,
      message: `El delivery ${orderNumber} ${label}`,
      color: ['CANCELLED', 'FAILED'].includes(status)
        ? 'red'
        : status === 'DELIVERED'
          ? 'green'
          : 'blue',
      link: '/delivery',
      metadata: { orderNumber, status },
    });
  }

  /**
   * Al cliente de la entrega (si tiene cuenta): cada cambio de estado, con
   * enlace al seguimiento. El código de entrega NO va en el aviso (se ve en
   * la pantalla bloqueada): solo dentro de la app.
   */
  async notifyCustomerDeliveryStatus(
    customerUserId: string,
    input: {
      deliveryId: string;
      orderNumber: string;
      commerceName: string;
      status: string;
      failureReason?: string | null;
    }
  ) {
    const messages: Record<string, string> = {
      ASSIGNED:
        'Ya tiene repartidor asignado. Ten a mano tu código de entrega.',
      PICKING_UP: 'El repartidor va a recoger tu pedido.',
      IN_TRANSIT: 'Tu pedido va en camino. Puedes seguirlo en el mapa.',
      DELIVERED: '¡Entregado! Cuéntanos cómo te fue con el repartidor.',
      CANCELLED: 'La entrega fue cancelada por el comercio.',
      FAILED: input.failureReason
        ? `No se pudo entregar: ${input.failureReason}`
        : 'No se pudo entregar. Escríbele al comercio desde el seguimiento.',
    };
    const message = messages[input.status];
    if (!message) return null;
    // createForUser (no create): `create` recibe el id de un COMERCIO, y con el id
    // de un usuario la FK de la notificación fallaba y el aviso se perdía en silencio.
    return this.createForUser(
      customerUserId,
      {
        type: NotificationType.DELIVERY,
        title: `📦 Tu pedido #${input.orderNumber} de ${input.commerceName}`,
        message,
        color: ['CANCELLED', 'FAILED'].includes(input.status)
          ? 'red'
          : input.status === 'DELIVERED'
            ? 'green'
            : 'blue',
        link: `/delivery-tracking/${input.deliveryId}`,
        metadata: {
          deliveryId: input.deliveryId,
          orderNumber: input.orderNumber,
          status: input.status,
        },
      },
      // «Va a recoger» es ruido; el resto el cliente quiere verlo aunque tenga
      // la app cerrada o mala señal.
      { telegram: input.status !== 'PICKING_UP' }
    );
  }

  /**
   * Al repartidor (a su cuenta, no al comercio): le asignaron una entrega. Sin
   * este aviso solo se enteraba si abría "Mis entregas" por su cuenta.
   */
  // Entrega que lleva rato sin repartidor: al comercio.
  async notifyDeliveryUnassigned(
    commerceId: string,
    input: { orderNumber: string; minutes: number }
  ) {
    return this.create(commerceId, {
      type: NotificationType.DELIVERY,
      title: `⏳ Entrega #${input.orderNumber} sin repartidor`,
      message: `Lleva ${input.minutes} min sin que nadie la tome. Asígnala a un repartidor o espera a que alguno la tome.`,
      color: 'yellow',
      link: '/delivery',
      metadata: { orderNumber: input.orderNumber, lateKind: 'UNASSIGNED' },
    });
  }

  // Entrega en curso que pasó su tiempo previsto: al comercio.
  async notifyDeliveryDelayed(
    commerceId: string,
    input: { orderNumber: string; driverName: string | null }
  ) {
    return this.create(commerceId, {
      type: NotificationType.DELIVERY,
      title: `⏰ Entrega #${input.orderNumber} demorada`,
      message: `Pasó el tiempo previsto${input.driverName ? ` y ${input.driverName} aún no la entrega` : ''}. Puedes escribirle por el chat de la entrega.`,
      color: 'red',
      link: '/delivery',
      metadata: { orderNumber: input.orderNumber, lateKind: 'LATE' },
    });
  }

  // Al cliente: que no tenga que adivinar si su pedido se perdió.
  async notifyCustomerDeliveryDelayed(
    customerUserId: string,
    input: { deliveryId: string; orderNumber: string; commerceName: string }
  ) {
    return this.createForUser(
      customerUserId,
      {
        type: NotificationType.DELIVERY,
        title: `⏰ Tu pedido #${input.orderNumber} de ${input.commerceName} se está demorando`,
        message:
          'Va más lento de lo previsto. Mira dónde va en el seguimiento o escríbele al repartidor por el chat.',
        color: 'yellow',
        link: `/delivery-tracking/${input.deliveryId}`,
        metadata: {
          deliveryId: input.deliveryId,
          orderNumber: input.orderNumber,
          lateKind: 'LATE',
        },
      },
      { telegram: true }
    );
  }

  // Entrega nueva sin repartidor: avisa a los libres del comercio para que la tomen.
  async notifyDeliveryAvailable(
    driverUserId: string,
    input: {
      deliveryId: string;
      orderNumber: string;
      commerceName: string;
      address: string;
      fee: number;
    }
  ) {
    return this.createForUser(
      driverUserId,
      {
        type: NotificationType.DELIVERY,
        title: `🛵 Entrega disponible #${input.orderNumber}`,
        message: `${input.commerceName} tiene una entrega en ${input.address.slice(0, 80)}${input.fee > 0 ? ` (envío $${input.fee.toFixed(2)})` : ''}. Tómala desde Mis Entregas.`,
        color: 'blue',
        link: '/my-deliveries',
        metadata: {
          deliveryId: input.deliveryId,
          orderNumber: input.orderNumber,
        },
      },
      { telegram: true }
    );
  }

  async notifyDriverAssigned(
    driverUserId: string,
    input: {
      deliveryId: string;
      orderNumber: string;
      commerceName: string;
      address: string;
    }
  ) {
    return this.createForUser(
      driverUserId,
      {
        type: NotificationType.DELIVERY,
        title: `🛵 Nueva entrega #${input.orderNumber}`,
        message: `${input.commerceName} te asignó una entrega en ${input.address.slice(0, 80)}.`,
        color: 'blue',
        link: '/my-deliveries',
        metadata: {
          deliveryId: input.deliveryId,
          orderNumber: input.orderNumber,
        },
      },
      { telegram: true }
    );
  }

  /** Al repartidor anterior: la entrega pasó a otro y ya no debe ir. */
  async notifyDriverUnassigned(
    driverUserId: string,
    input: { orderNumber: string; commerceName: string }
  ) {
    return this.createForUser(
      driverUserId,
      {
        type: NotificationType.DELIVERY,
        title: `Entrega #${input.orderNumber} reasignada`,
        message: `${input.commerceName} reasignó esta entrega a otro repartidor: ya no tienes que hacerla.`,
        color: 'yellow',
        link: '/my-deliveries',
        metadata: { orderNumber: input.orderNumber },
      },
      { telegram: true }
    );
  }

  /** Al repartidor: el pedido se canceló y ya no hace falta llevarlo. */
  async notifyDriverDeliveryCancelled(
    driverUserId: string,
    input: { orderNumber: string }
  ) {
    return this.createForUser(
      driverUserId,
      {
        type: NotificationType.DELIVERY,
        title: `❌ Entrega #${input.orderNumber} cancelada`,
        message:
          'El pedido se canceló: ya no tienes que llevarlo. Si ya lo tenías contigo, devuélvelo al comercio.',
        color: 'red',
        link: '/my-deliveries',
        metadata: { orderNumber: input.orderNumber },
      },
      { telegram: true }
    );
  }

  /** Al repartidor: el comercio registró su rendición (con ganancia y diferencia). */
  async notifyDriverSettlement(
    driverUserId: string,
    input: {
      commerceName: string;
      earnings: string;
      // Con signo: positivo = el repartidor entregó efectivo; negativo = le pagaron.
      cashReceived: string;
      difference: string;
    }
  ) {
    const diff = Number(input.difference);
    const moved = Number(input.cashReceived);
    const detail =
      diff === 0
        ? 'Sin diferencias.'
        : diff < 0
          ? `Faltaron $${Math.abs(diff).toFixed(2)}.`
          : `Sobraron $${diff.toFixed(2)}.`;
    const movement =
      moved < 0
        ? `te pagó $${Math.abs(moved).toFixed(2)}`
        : `recibió $${moved.toFixed(2)} de tu efectivo`;
    return this.createForUser(
      driverUserId,
      {
        type: NotificationType.DELIVERY,
        title: '💵 Rendición registrada',
        message: `${input.commerceName} registró tu rendición: ${movement}. Tu ganancia por envíos: $${input.earnings}. ${detail}`,
        color: diff === 0 ? 'green' : 'yellow',
        link: '/my-deliveries',
      },
      { telegram: true }
    );
  }

  async notifyDriverGraceExpiringSoon(
    commerceId: string,
    driverName: string,
    daysLeft: number
  ) {
    return this.create(commerceId, {
      type: NotificationType.DELIVERY,
      title: '⚠️ Repartidor sin cuenta verificada',
      message: `${driverName} no tiene cuenta verificada. En ${daysLeft} día${daysLeft === 1 ? '' : 's'} dejará de poder recibir entregas — invítalo a registrarse.`,
      color: 'yellow',
      link: '/delivery',
      metadata: { driverName, daysLeft },
    });
  }

  async notifyDriverInvitationAccepted(commerceId: string, driverName: string) {
    return this.create(commerceId, {
      type: NotificationType.DELIVERY,
      title: '🛵 Repartidor vinculado',
      message: `${driverName} aceptó tu invitación y ya está disponible para recibir entregas`,
      color: 'green',
      link: '/delivery',
      metadata: { driverName },
    });
  }

  async notifyNewCatalogOrder(
    commerceId: string,
    buyerName: string,
    productName: string,
    quantity: number,
    totalEstimate?: number
  ) {
    const total = totalEstimate
      ? ` · $${new Intl.NumberFormat('es-CO').format(totalEstimate)}`
      : '';
    return this.create(commerceId, {
      type: NotificationType.ORDER,
      title: '🛒 Nuevo pedido del marketplace',
      message: `${buyerName} solicitó ${quantity}x ${productName}${total}`,
      link: '/orders',
      metadata: { buyerName, productName, quantity, totalEstimate },
    });
  }

  async notifyAppointmentSoon(
    commerceId: string,
    customerName: string,
    date: Date,
    partySize: number
  ) {
    const hora = date.toLocaleTimeString('es-VE', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return this.create(commerceId, {
      type: NotificationType.APPOINTMENT,
      title: '⏰ Reserva en 1 hora',
      message: `${customerName} (${partySize} ${partySize === 1 ? 'persona' : 'personas'}) a las ${hora}.`,
      link: '/appointments',
      metadata: { customerName, date: date.toISOString(), partySize },
    });
  }

  async notifyExpensesOverdue(commerceId: string, count: number) {
    return this.create(commerceId, {
      type: NotificationType.EXPENSE,
      title: count === 1 ? 'Un gasto venció' : `${count} gastos vencieron`,
      message:
        count === 1
          ? 'Tienes un gasto pendiente cuya fecha ya pasó.'
          : `Tienes ${count} gastos pendientes cuya fecha ya pasó.`,
      color: 'red',
      link: '/expenses',
      metadata: { count },
    });
  }

  // ── Compra grupal ─────────────────────────────────────────────────────────
  async notifyGroupBuyingPledge(
    organizerId: string,
    title: string,
    quantity: number,
    withdrawn: boolean
  ) {
    return this.createForUser(organizerId, {
      type: NotificationType.ACTIVITY,
      title: withdrawn
        ? '↩️ Retiraron un compromiso'
        : '🤝 Nuevo compromiso en tu compra grupal',
      message: withdrawn
        ? `Un comercio retiró su compromiso en "${title}".`
        : `Un comercio se comprometió con ${quantity} en "${title}".`,
      link: '/group-buying',
      metadata: { title, quantity, withdrawn },
    });
  }

  async notifyGroupBuyingClosed(
    commerceId: string,
    title: string,
    unitPrice: number | null,
    quantity: number
  ) {
    return this.create(commerceId, {
      type: NotificationType.ACTIVITY,
      title: 'Compra grupal cerrada',
      message:
        unitPrice !== null
          ? `"${title}" cerró con precio final de ${unitPrice.toFixed(2)} por unidad. Tu compromiso: ${quantity}.`
          : `"${title}" cerró sin alcanzar un tramo de precio. Tu compromiso: ${quantity}.`,
      link: '/group-buying',
      metadata: { title, unitPrice, quantity },
    });
  }

  async notifyGroupBuyingCancelled(commerceId: string, title: string) {
    return this.create(commerceId, {
      type: NotificationType.ACTIVITY,
      title: 'Compra grupal cancelada',
      message: `El organizador canceló "${title}". Tu compromiso queda sin efecto.`,
      color: 'red',
      link: '/group-buying',
      metadata: { title },
    });
  }

  async notifyGroupBuyingAccessDecision(
    commerceId: string,
    granted: boolean,
    level: string,
    reason?: string | null
  ) {
    const label = level === 'ORGANIZER' ? 'organizar' : 'participar en';
    return this.create(commerceId, {
      type: NotificationType.ACTIVITY,
      title: granted
        ? 'Acceso a Compra Agrupada aprobado'
        : 'Acceso a Compra Agrupada actualizado',
      message: granted
        ? `Ya puedes ${label} campañas de Compra Agrupada.`
        : `La administración no habilitó tu acceso a Compra Agrupada.${reason ? ` Motivo: ${reason}` : ''}`,
      color: granted ? 'green' : 'red',
      link: '/group-buying',
      metadata: { granted, level },
    });
  }

  async notifyLowStock(commerceId: string, productName: string, stock: number) {
    return this.create(commerceId, {
      type: NotificationType.INVENTORY,
      title: 'Stock bajo',
      message: `El producto "${productName}" tiene stock bajo (${stock} unidades)`,
      color: 'yellow',
      link: '/menu',
      metadata: { productName, stock },
    });
  }

  // Business Shield — MARGIN_DROP: el margen calculado con el costo de
  // reposición real (última compra registrada) cayó por debajo del margen
  // histórico (Product.cost). Ver WORKPLACE_VISION.md secciones 4/21.
  async notifyMarginDrop(
    commerceId: string,
    productName: string,
    marginHistoricalPct: number,
    marginReplacementPct: number
  ) {
    return this.create(commerceId, {
      type: NotificationType.INVENTORY,
      title: '⚠️ Margen de reposición en riesgo',
      message: `"${productName}" tiene margen histórico de ${marginHistoricalPct.toFixed(1)}%, pero solo ${marginReplacementPct.toFixed(1)}% usando el costo de reposición real. Si mantienes el precio actual, podrías no cubrir el costo de reponerlo.`,
      color: 'yellow',
      link: '/menu',
      metadata: { productName, marginHistoricalPct, marginReplacementPct },
    });
  }

  // Business Shield — SUPPLIER_PRICE_CHANGE: un proveedor subió su precio más
  // allá del umbral configurado en un periodo reciente (ver
  // SuppliersService.compareForProduct — mismo cálculo de variación %).
  async notifySupplierPriceChange(
    commerceId: string,
    supplierName: string,
    productName: string,
    priceChangePct: number,
    lookbackDays: number
  ) {
    return this.create(commerceId, {
      type: NotificationType.INVENTORY,
      title: '📈 Proveedor subió de precio',
      message: `${supplierName} aumentó el precio de "${productName}" un ${priceChangePct.toFixed(1)}% en los últimos ${lookbackDays} días.`,
      color: 'yellow',
      link: '/suppliers',
      metadata: { supplierName, productName, priceChangePct, lookbackDays },
    });
  }

  async notifyEscrowFundsNeeded(
    clientId: string,
    providerName: string,
    serviceName: string,
    amount: number
  ) {
    return this.createForUser(
      clientId,
      {
        type: NotificationType.SYSTEM,
        title: '⚠️ Paga la garantía para continuar',
        message: `${providerName} fijó el precio de "${serviceName}" en $${amount.toFixed(2)}. Paga la garantía de Pago Protegido desde la solicitud para continuar.`,
        link: '/service-requests',
        metadata: { providerName, serviceName, amount },
      },
      { email: true }
    );
  }

  async notifyEscrowHeld(
    clientId: string,
    providerName: string,
    serviceName: string,
    amount: number
  ) {
    return this.createForUser(clientId, {
      type: NotificationType.SYSTEM,
      title: '✅ Garantía retenida',
      message: `La plataforma retiene $${amount.toFixed(2)} como garantía para "${serviceName}" con ${providerName}. Se liberará al confirmar la finalización del servicio.`,
      link: '/service-requests',
      metadata: { providerName, serviceName, amount },
    });
  }

  // Notifica a la CONTRAPARTE (no a quien abrió la disputa) que la
  // transacción quedó congelada hasta que un admin la resuelva.
  async notifyEscrowDisputeOpened(counterpartyId: string, entityName: string) {
    return this.createForUser(
      counterpartyId,
      {
        type: NotificationType.SYSTEM,
        title: '⚠️ Disputa abierta',
        message: `Se abrió una disputa sobre "${entityName}" — la garantía retenida queda congelada hasta que el equipo de soporte la revise.`,
        link: '/wallet',
        metadata: { entityName },
      },
      { email: true }
    );
  }

  // Oferta nueva de una tienda que el usuario sigue. Solo a la bandeja: sin
  // push ni correo, para que seguir una tienda no se vuelva ruido.
  /** Sello nuevo en la tarjeta de fidelidad de una tienda (o tarjeta completa). */
  async notifyLoyaltyStamp(
    userId: string,
    info: {
      storeName: string;
      stamps: number;
      required: number;
      reward: string;
      complete: boolean;
    }
  ) {
    return this.createForUser(userId, {
      type: NotificationType.SYSTEM,
      icon: 'TicketIcon',
      color: 'green',
      title: info.complete
        ? `🎁 ¡Completaste tu tarjeta de ${info.storeName}!`
        : `🎟️ Sumaste un sello en ${info.storeName}`,
      message: info.complete
        ? `Tu premio: ${info.reward}. Canjéalo en tu próximo pedido.`
        : `Llevas ${info.stamps} de ${info.required}. Al completar la tarjeta: ${info.reward}.`,
      link: '/my-orders?tab=catalog',
      metadata: { loyalty: true },
    });
  }

  /** «¿Repetimos tu pedido?»: el ritmo de compra de la persona ya se cumplió. */
  async notifyReorderReminder(
    userId: string,
    info: { storeName: string; daysSince: number; orderId: string }
  ) {
    return this.createForUser(
      userId,
      {
        type: NotificationType.SYSTEM,
        icon: 'ArrowPathIcon',
        color: 'blue',
        title: `🔁 ¿Repetimos tu pedido de ${info.storeName}?`,
        message: `Hace ${info.daysSince} días pediste ahí. Con un toque armas el mismo pedido con los precios de hoy.`,
        link: `/my-orders?reorder=${info.orderId}`,
        metadata: { reorderReminder: true },
      },
      { telegram: true }
    );
  }

  async notifyStoreOffer(
    userId: string,
    info: {
      storeName: string;
      productName: string;
      priceLabel: string;
      previousLabel: string;
      percent: number;
      link: string;
    }
  ) {
    return this.createForUser(
      userId,
      {
        type: NotificationType.SYSTEM,
        icon: 'TagIcon',
        color: 'green',
        title: `🏷️ Oferta en ${info.storeName}`,
        message: `${info.productName}: ${info.priceLabel} (antes ${info.previousLabel}, -${info.percent}%)`,
        link: info.link,
        metadata: { storeOffer: true },
      },
      { push: false }
    );
  }

  // Bajó el precio de un producto que el usuario guardó como favorito. Lo pidió
  // explícitamente al guardarlo, así que va también por Telegram y push.
  async notifyFavoritePriceDrop(
    userId: string,
    info: {
      productName: string;
      storeName: string;
      priceLabel: string;
      previousLabel: string;
      percent: number;
      link: string;
    }
  ) {
    return this.createForUser(
      userId,
      {
        type: NotificationType.SYSTEM,
        icon: 'TagIcon',
        color: 'green',
        title: `💚 Bajó un favorito: ${info.productName}`,
        message: `${info.storeName}: ${info.priceLabel} (antes ${info.previousLabel}, -${info.percent}%)`,
        link: info.link,
        metadata: { favoritePriceDrop: true },
      },
      { telegram: true }
    );
  }

  // Resumen semanal: ofertas en favoritos y tiendas que sigue, en un solo aviso.
  static readonly WEEKLY_DIGEST_TITLE = '🛍️ Tu resumen de la semana';
  async notifyWeeklyDigest(
    userId: string,
    info: {
      picks: {
        name: string;
        commerceName: string;
        priceLabel: string;
        percent: number;
        favorite: boolean;
      }[];
      total: number;
    }
  ) {
    const lines = info.picks.map(
      (p) =>
        `${p.favorite ? '💚' : '🏷️'} ${p.name} (${p.commerceName}): ${p.priceLabel}, -${p.percent}%`
    );
    const more =
      info.total > info.picks.length
        ? `\n…y ${info.total - info.picks.length} más.`
        : '';
    return this.createForUser(
      userId,
      {
        type: NotificationType.SYSTEM,
        icon: 'TagIcon',
        color: 'green',
        title: NotificationsService.WEEKLY_DIGEST_TITLE,
        message: `Ofertas en lo que sigues:\n${lines.join('\n')}${more}`,
        link: '/search',
        metadata: { weeklyDigest: true },
      },
      { push: false, telegram: true }
    );
  }

  async notifyEscrowDisputeResolved(
    userId: string,
    entityName: string,
    amount: number
  ) {
    return this.createForUser(
      userId,
      {
        type: NotificationType.SYSTEM,
        title: '⚖️ Disputa resuelta',
        message: `La disputa sobre "${entityName}" fue resuelta: se te acreditaron $${amount.toFixed(2)}.`,
        link: '/wallet',
        metadata: { entityName, amount },
      },
      { email: true }
    );
  }

  async notifyPriceChangeProposed(
    clientId: string,
    providerName: string,
    serviceName: string,
    deltaAmount: number
  ) {
    return this.createForUser(
      clientId,
      {
        type: NotificationType.SYSTEM,
        title: '📋 Nueva propuesta de aumento de precio',
        message: `${providerName} propuso agregar ítems a "${serviceName}" por un aumento de $${deltaAmount.toFixed(2)}. Revisa y aprueba o rechaza la propuesta.`,
        link: '/service-requests',
        metadata: { providerName, serviceName, deltaAmount },
      },
      { email: true }
    );
  }

  async notifyPriceChangeApproved(
    providerId: string,
    clientName: string,
    serviceName: string,
    deltaAmount: number
  ) {
    return this.createForUser(providerId, {
      type: NotificationType.SYSTEM,
      title: '✅ Aumento de precio aprobado',
      message: `${clientName} aprobó tu propuesta de aumento de $${deltaAmount.toFixed(2)} para "${serviceName}".`,
      link: '/service-requests',
      metadata: { clientName, serviceName, deltaAmount },
    });
  }

  async notifyPriceChangeRejected(
    providerId: string,
    clientName: string,
    serviceName: string,
    deltaAmount: number,
    reason?: string
  ) {
    return this.createForUser(providerId, {
      type: NotificationType.SYSTEM,
      title: '❌ Aumento de precio rechazado',
      message: `${clientName} rechazó tu propuesta de aumento de $${deltaAmount.toFixed(2)} para "${serviceName}".${reason ? ` Motivo: ${reason}` : ''}`,
      link: '/service-requests',
      metadata: { clientName, serviceName, deltaAmount, reason },
    });
  }

  async notifyPriceChangeApprovedPendingFunds(
    clientId: string,
    providerName: string,
    serviceName: string,
    deltaAmount: number
  ) {
    return this.createForUser(
      clientId,
      {
        type: NotificationType.SYSTEM,
        title: '⚠️ Paga la garantía del aumento aprobado',
        message: `Aprobaste un aumento de $${deltaAmount.toFixed(2)} para "${serviceName}". Paga la garantía de ese monto desde la solicitud para retenerla.`,
        link: '/service-requests',
        metadata: { providerName, serviceName, deltaAmount },
      },
      { email: true }
    );
  }

  async notifyPriceChangeProposalInvalidated(
    providerId: string,
    serviceName: string
  ) {
    return this.createForUser(providerId, {
      type: NotificationType.SYSTEM,
      title: 'Propuesta de aumento invalidada',
      message: `Tu propuesta de aumento para "${serviceName}" quedó invalidada porque la solicitud cambió de estado.`,
      link: '/service-requests',
      metadata: { serviceName },
    });
  }

  async notifyFreelancerApplicationReviewed(
    userId: string,
    status: 'APPROVED' | 'REJECTED',
    rejectionReason?: string
  ) {
    if (status === 'APPROVED') {
      return this.createForUser(userId, {
        type: NotificationType.SYSTEM,
        title: '🎉 ¡Ya eres freelancer!',
        message:
          'Tu solicitud fue aprobada. Ya puedes publicar servicios y recibir solicitudes de clientes.',
        link: '/my-services',
        metadata: { status },
      });
    }
    return this.createForUser(userId, {
      type: NotificationType.SYSTEM,
      title: '❌ Solicitud de freelancer rechazada',
      message: rejectionReason
        ? `Tu solicitud para convertirte en freelancer fue rechazada: ${rejectionReason}`
        : 'Tu solicitud para convertirte en freelancer fue rechazada.',
      link: '/profile',
      metadata: { status, rejectionReason },
    });
  }

  async notifyProfileActivationReviewed(
    userId: string,
    profileTypeLabel: string,
    status: 'ACTIVE' | 'REJECTED',
    rejectionReason?: string
  ) {
    if (status === 'ACTIVE') {
      return this.createForUser(
        userId,
        {
          type: NotificationType.SYSTEM,
          title: `🎉 ¡Nuevo perfil activado: ${profileTypeLabel}!`,
          message: `Tu solicitud para activar el perfil de ${profileTypeLabel} fue aprobada.`,
          link: '/profile',
          metadata: { status },
        },
        { email: true }
      );
    }
    return this.createForUser(
      userId,
      {
        type: NotificationType.SYSTEM,
        title: `❌ Solicitud de perfil ${profileTypeLabel} rechazada`,
        message: rejectionReason
          ? `Tu solicitud para activar el perfil de ${profileTypeLabel} fue rechazada: ${rejectionReason}`
          : `Tu solicitud para activar el perfil de ${profileTypeLabel} fue rechazada.`,
        link: '/profile',
        metadata: { status, rejectionReason },
      },
      { email: true }
    );
  }

  async notifyDepositReviewed(
    userId: string,
    amount: number,
    approved: boolean,
    rejectionReason?: string | null
  ) {
    const monto = `$${amount.toFixed(2)}`;
    return this.createForUser(
      userId,
      approved
        ? {
            type: NotificationType.SYSTEM,
            title: '✅ Depósito acreditado',
            message: `Tu depósito de ${monto} fue aprobado y ya está en tu billetera.`,
            link: '/wallet',
            metadata: { approved },
          }
        : {
            type: NotificationType.SYSTEM,
            title: '❌ Depósito rechazado',
            message: rejectionReason
              ? `Tu depósito de ${monto} fue rechazado: ${rejectionReason}`
              : `Tu depósito de ${monto} fue rechazado.`,
            link: '/wallet',
            metadata: { approved, rejectionReason },
          },
      { email: true }
    );
  }

  // El correo de KYC ya lo envía KycService; aquí solo bandeja y push.
  async notifyKycReviewed(
    userId: string,
    approved: boolean,
    rejectionReason?: string | null
  ) {
    return this.createForUser(
      userId,
      approved
        ? {
            type: NotificationType.SYSTEM,
            title: '✅ Identidad verificada',
            message: 'Tu verificación de identidad fue aprobada.',
            link: '/verification',
            metadata: { approved },
          }
        : {
            type: NotificationType.SYSTEM,
            title: '❌ Verificación rechazada',
            message: rejectionReason
              ? `Tu verificación fue rechazada: ${rejectionReason}. Puedes enviarla de nuevo.`
              : 'Tu verificación fue rechazada. Puedes enviarla de nuevo.',
            link: '/verification',
            metadata: { approved, rejectionReason },
          }
    );
  }

  // ── Planes y suscripciones ────────────────────────────────────────────────
  private fmtDate(d: Date | null | undefined) {
    return d
      ? d.toLocaleDateString('es-VE', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
      : null;
  }

  async notifyPlanApproved(
    userId: string,
    planName: string,
    endAt?: Date | null
  ) {
    const hasta = this.fmtDate(endAt);
    return this.createForUser(
      userId,
      {
        type: NotificationType.SYSTEM,
        title: `🎉 Plan ${planName} activado`,
        message: hasta
          ? `Tu solicitud fue aprobada. Tu plan ${planName} está activo hasta el ${hasta}.`
          : `Tu solicitud fue aprobada. Tu plan ${planName} ya está activo.`,
        link: '/my-plan',
        metadata: { planName },
      },
      { email: true }
    );
  }

  async notifyPlanRejected(
    userId: string,
    planName: string,
    reason?: string | null
  ) {
    return this.createForUser(
      userId,
      {
        type: NotificationType.SYSTEM,
        title: `❌ Solicitud del plan ${planName} rechazada`,
        message: reason
          ? `No pudimos aprobar tu solicitud del plan ${planName}: ${reason}`
          : `No pudimos aprobar tu solicitud del plan ${planName}.`,
        link: '/my-plan',
        metadata: { planName, reason },
      },
      { email: true }
    );
  }

  async notifyPlanAssigned(
    userId: string,
    planName: string,
    endAt?: Date | null
  ) {
    const hasta = this.fmtDate(endAt);
    return this.createForUser(userId, {
      type: NotificationType.SYSTEM,
      title: `✅ Se te asignó el plan ${planName}`,
      message: hasta
        ? `Tu plan ${planName} está activo hasta el ${hasta}.`
        : `Tu plan ${planName} ya está activo.`,
      link: '/my-plan',
      metadata: { planName },
    });
  }

  async notifyPlanExpiringSoon(userId: string, planName: string, endAt: Date) {
    return this.createForUser(
      userId,
      {
        type: NotificationType.SYSTEM,
        title: `⏳ Tu plan ${planName} vence pronto`,
        message: `Vence el ${this.fmtDate(endAt)}. Renuévalo para no perder tus módulos.`,
        link: '/pricing',
        metadata: { planName, endAt: endAt.toISOString() },
      },
      { email: true }
    );
  }

  async notifyPlanExpired(userId: string, planName: string) {
    return this.createForUser(
      userId,
      {
        type: NotificationType.SYSTEM,
        title: `⚠️ Tu plan ${planName} venció`,
        message:
          'Algunos módulos pueden haber dejado de estar disponibles. Renueva tu plan para recuperarlos.',
        link: '/pricing',
        metadata: { planName },
      },
      { email: true }
    );
  }

  async notifyPlanChangeActivated(userId: string, planName: string) {
    return this.createForUser(userId, {
      type: NotificationType.SYSTEM,
      title: `🔄 Ahora estás en el plan ${planName}`,
      message: `Tu plan anterior venció y se activó el cambio que programaste: ${planName}.`,
      link: '/my-plan',
      metadata: { planName },
    });
  }

  async notifyNewReview(
    targetUserId: string,
    authorName: string,
    rating: number,
    targetUsername?: string
  ) {
    return this.createForUser(targetUserId, {
      type: NotificationType.REVIEW,
      title: '⭐ Nueva reseña recibida',
      message: `${authorName} te dejó una reseña de ${rating}★`,
      link: targetUsername ? `/p/${targetUsername}` : undefined,
      metadata: { authorName, rating },
    });
  }

  async notifyReviewResponse(
    authorUserId: string,
    targetName: string,
    targetUsername?: string
  ) {
    return this.createForUser(authorUserId, {
      type: NotificationType.REVIEW,
      title: '💬 Respondieron tu reseña',
      message: `${targetName} respondió a la reseña que dejaste`,
      link: targetUsername ? `/p/${targetUsername}` : undefined,
      metadata: { targetName },
    });
  }

  // Avisa a todo el equipo de moderación (SUPERADMIN/ADMIN) de un nuevo reporte
  async notifyReviewReported(reason: string) {
    await this.notifyModerators({
      type: NotificationType.REVIEW,
      title: '🚩 Reseña reportada',
      message: `Motivo: ${reason}`,
      link: '/landing-admin',
      metadata: { reason },
    });
  }

  async notifyReportFiled(entityType: string, reason: string) {
    const labels: Record<string, string> = {
      CATALOG_ORDER: 'un pedido',
      SERVICE_REQUEST: 'una solicitud de servicio',
      ORDER: 'un pedido de comida',
      SERVICE: 'un servicio publicado',
      PRODUCT: 'un producto del catálogo',
      COMMERCE: 'un comercio',
      DELIVERY: 'una entrega',
      GENERAL: 'la app',
    };
    const label = labels[entityType] ?? entityType.toLowerCase();
    await this.notifyModerators({
      type: NotificationType.SYSTEM,
      title: '🚩 Problema reportado',
      message: `Un usuario reportó un problema con ${label}: ${reason}`,
      link: '/landing-admin',
      metadata: { entityType, reason },
    });
  }

  /**
   * Avisa a los admins de que hay algo esperando su revisión (depósito, KYC,
   * retiro...). Sin esto las solicitudes solo se ven si alguien abre la cola.
   */
  async notifyAdminsPendingReview(label: string, link: string) {
    await this.notifyModerators({
      type: NotificationType.ACTIVITY,
      title: `📥 Nueva solicitud pendiente: ${label}`,
      message: 'Espera tu revisión en el panel de administración.',
      link,
      metadata: { pending: label },
    });
  }

  private async notifyModerators(dto: CreateNotificationDto) {
    const moderators = await this.prisma.user.findMany({
      where: { role: { in: ['SUPERADMIN', 'ADMIN'] } },
      select: { id: true },
    });
    await Promise.all(
      moderators.map((m) => this.createForUser(m.id, dto).catch(() => {}))
    );
  }

  // ── REST handlers ─────────────────────────────────────────────────────────
  // Avisos del negocio y/o de la persona, según lo que tenga el usuario.
  private scopeWhere(scope: { commerceId?: string; userId?: string }) {
    const owners: Array<{ commerceId: string } | { userId: string }> = [];
    if (scope.commerceId) owners.push({ commerceId: scope.commerceId });
    if (scope.userId) owners.push({ userId: scope.userId });
    // Sin ninguno no debe coincidir con nada (nunca con avisos de otros).
    if (owners.length === 0) return { id: '__none__' };
    return owners.length === 1 ? owners[0] : { OR: owners };
  }

  async findAll(
    scope: { commerceId?: string; userId?: string },
    query: { unread?: string; page?: string; limit?: string }
  ) {
    const page = Math.max(1, parseInt(query.page ?? '1'));
    const limit = Math.min(50, Math.max(1, parseInt(query.limit ?? '30')));
    const skip = (page - 1) * limit;

    const where: any = { ...this.scopeWhere(scope) };
    if (query.unread === 'true') where.read = false;

    const [data, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({
        where: { ...this.scopeWhere(scope), read: false },
      }),
    ]);

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      unreadCount,
    };
  }

  async markAsRead(
    id: string,
    scope: { commerceId?: string; userId?: string }
  ) {
    return this.prisma.notification.update({
      where: { id, ...this.scopeWhere(scope) } as any,
      data: { read: true, readAt: new Date() },
    });
  }

  async markAllAsRead(scope: { commerceId?: string; userId?: string }) {
    await this.prisma.notification.updateMany({
      where: { ...this.scopeWhere(scope), read: false },
      data: { read: true, readAt: new Date() },
    });
    return { message: 'Todas las notificaciones marcadas como leídas' };
  }

  async remove(id: string, scope: { commerceId?: string; userId?: string }) {
    await this.prisma.notification.delete({
      where: { id, ...this.scopeWhere(scope) } as any,
    });
    return { message: 'Notificación eliminada' };
  }

  async clearAll(scope: { commerceId?: string; userId?: string }) {
    await this.prisma.notification.deleteMany({
      where: this.scopeWhere(scope),
    });
    return { message: 'Todas las notificaciones eliminadas' };
  }

  async getUnreadCount(scope: { commerceId?: string; userId?: string }) {
    const count = await this.prisma.notification.count({
      where: { ...this.scopeWhere(scope), read: false },
    });
    return { count };
  }

  // ── Device tokens (push notifications) ───────────────────────────────────
  async registerDeviceToken(userId: string, dto: RegisterDeviceTokenDto) {
    return this.prisma.deviceToken.upsert({
      where: { token: dto.token },
      create: { token: dto.token, platform: dto.platform, userId },
      update: { userId, platform: dto.platform },
    });
  }

  async removeDeviceToken(userId: string, token: string) {
    await this.prisma.deviceToken.deleteMany({ where: { token, userId } });
    return { message: 'Token de dispositivo eliminado' };
  }

  // Push nativo (APK en segundo plano). Sin await: FCM no debe frenar la
  // operación que notifica; PushService es un no-op sin credenciales Firebase.
  private async sendPush(
    userId: string,
    notification: {
      title: string;
      message: string;
      link?: string | null;
      type?: string;
    }
  ) {
    this.push
      .sendToUser(userId, {
        title: notification.title,
        message: notification.message,
        link: notification.link,
        type: notification.type,
      })
      .catch(() => {});
  }

  // ── Helpers ───────────────────────────────────────────────────────────────
  private defaultIcon(type: NotificationType): string {
    const map: Record<NotificationType, string> = {
      ORDER: 'ShoppingBagIcon',
      DELIVERY: 'TruckIcon',
      INVENTORY: 'ExclamationTriangleIcon',
      APPOINTMENT: 'CalendarIcon',
      EXPENSE: 'BanknotesIcon',
      REVIEW: 'StarIcon',
      SERVICE_REQUEST: 'ChatBubbleLeftRightIcon',
      SYSTEM: 'BellIcon',
      ACTIVITY: 'BellIcon',
    };
    return map[type] ?? 'BellIcon';
  }

  private defaultColor(type: NotificationType): string {
    const map: Record<NotificationType, string> = {
      ORDER: 'blue',
      DELIVERY: 'green',
      INVENTORY: 'yellow',
      APPOINTMENT: 'purple',
      EXPENSE: 'red',
      REVIEW: 'amber',
      SERVICE_REQUEST: 'blue',
      SYSTEM: 'gray',
      ACTIVITY: 'purple',
    };
    return map[type] ?? 'gray';
  }
}
