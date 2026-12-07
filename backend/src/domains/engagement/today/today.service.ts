import { Inject, Injectable } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CommerceResolverService } from '../../../common/commerce-resolver/commerce-resolver.service';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  PERMISSIONS_FACADE,
  PermissionsFacade,
} from '../../identity-access/permissions/permissions.facade';

export type TodaySeverity = 'normal' | 'late' | 'overdue';

export interface TodayItem {
  key: string;
  label: string;
  hint: string;
  count: number;
  /** Fecha del pendiente más antiguo (o el vencimiento más próximo). */
  oldestAt: string | null;
  to: string;
  severity: TodaySeverity;
  /** true = `oldestAt` es desde cuándo espera (se muestra "hace N días"). */
  waiting: boolean;
  /** Indicador en lugar del conteo (p. ej. "4 h"); no es un pendiente. */
  metric?: string;
}

interface Measured {
  count: number;
  oldest: Date | null;
  /** Texto propio cuando el pendiente se describe mejor que por su edad. */
  hint?: string;
  severity?: TodaySeverity;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Severidad por antigüedad: cada tipo de pendiente tiene su propio reloj. */
export function ageSeverity(
  oldest: Date | null,
  lateAfterMs: number,
  overdueAfterMs: number,
  now = Date.now()
): TodaySeverity {
  if (!oldest) return 'normal';
  const age = now - oldest.getTime();
  if (age >= overdueAfterMs) return 'overdue';
  if (age >= lateAfterMs) return 'late';
  return 'normal';
}

const ACTIVE_STATEMENTS = ['ISSUED', 'OVERDUE', 'SUSPENDED'] as const;

/**
 * "Qué hacer hoy" del vendedor: lo que espera una acción suya, con su propio
 * reloj (un pedido sin confirmar se atrasa en horas; una solicitud, en días).
 * Solo cuenta lo que ese usuario puede abrir: permisos de cada pantalla y
 * Commerce propio para lo que opera sobre un comercio.
 */
@Injectable()
export class TodayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commerce: CommerceResolverService,
    @Inject(PERMISSIONS_FACADE) private readonly permissions: PermissionsFacade
  ) {}

  private can(user: { id: string; role: Role }, key: string) {
    if (user.role === Role.SUPERADMIN) return Promise.resolve(true);
    return this.permissions.hasEffectivePermission(user.id, user.role, key);
  }

  private async oldestOf(
    model: 'order' | 'delivery' | 'appointment' | 'serviceRequest',
    where: Record<string, unknown>,
    field = 'createdAt'
  ): Promise<Measured> {
    const delegate = (this.prisma as any)[model];
    const [count, first] = await Promise.all([
      delegate.count({ where }),
      delegate.findFirst({
        where,
        orderBy: { [field]: 'asc' },
        select: { [field]: true },
      }),
    ]);
    return { count, oldest: (first?.[field] as Date | undefined) ?? null };
  }

  async getToday(user: { id: string; role: Role }): Promise<TodayItem[]> {
    // SUPERADMIN/ADMIN no operan un comercio: su cola es /admin-queue.
    if (user.role === Role.SUPERADMIN || user.role === Role.ADMIN) return [];
    // Un usuario NORMAL no vende: ve lo suyo (compras, envíos, carreras).
    if (user.role === Role.NORMAL) return this.getPersonal(user.id);

    const commerceId = await this.commerce.find(user.id);
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(startOfDay.getTime() + DAY);

    type Source = {
      key: string;
      label: string;
      hint: string;
      to: string;
      permission: string;
      needsCommerce: boolean;
      late: number;
      overdue: number;
      waiting: boolean;
      run: () => Promise<Measured>;
    };

    const sources: Source[] = [
      {
        key: 'orders',
        label: 'Pedidos por confirmar',
        hint: 'Clientes esperando que aceptes su pedido',
        to: '/orders',
        permission: 'orders:view',
        needsCommerce: true,
        late: 30 * 60_000,
        overdue: 3 * HOUR,
        waiting: true,
        run: () => this.oldestOf('order', { commerceId, status: 'PENDING' }),
      },
      {
        key: 'deliveries',
        label: 'Entregas sin repartidor',
        hint: 'Pedidos listos para salir sin nadie asignado',
        to: '/delivery',
        permission: 'delivery:view',
        needsCommerce: true,
        late: 30 * 60_000,
        overdue: 2 * HOUR,
        waiting: true,
        run: () =>
          this.oldestOf('delivery', {
            commerceId,
            status: 'PENDING',
            driverId: null,
          }),
      },
      {
        key: 'appointments',
        label: 'Citas de hoy',
        hint: 'Agendadas para hoy y aún sin atender',
        to: '/appointments',
        permission: 'appointments:view',
        needsCommerce: true,
        late: Infinity,
        overdue: Infinity,
        waiting: false,
        run: () =>
          this.oldestOf(
            'appointment',
            {
              commerceId,
              status: { in: ['PENDING', 'CONFIRMED'] },
              date: { gte: startOfDay, lt: endOfDay },
            },
            'date'
          ),
      },
      {
        key: 'serviceRequests',
        label: 'Solicitudes sin responder',
        hint: 'Clientes que pidieron un servicio y esperan respuesta',
        to: '/service-requests',
        permission: 'service_requests:view',
        needsCommerce: false,
        late: 12 * HOUR,
        overdue: 2 * DAY,
        waiting: true,
        run: () =>
          this.oldestOf('serviceRequest', {
            providerId: user.id,
            status: 'PENDING',
          }),
      },
    ];

    const items: TodayItem[] = [];
    const measured = await Promise.all(
      sources.map(async (s) => {
        if (s.needsCommerce && !commerceId) return null;
        if (!(await this.can(user, s.permission))) return null;
        return { s, m: await s.run() };
      })
    );
    for (const r of measured) {
      if (!r) continue;
      items.push({
        key: r.s.key,
        label: r.s.label,
        hint: r.m.hint ?? r.s.hint,
        count: r.m.count,
        oldestAt: r.m.oldest?.toISOString() ?? null,
        to: r.s.to,
        severity:
          r.m.severity ?? ageSeverity(r.m.oldest, r.s.late, r.s.overdue),
        waiting: r.s.waiting,
      });
    }

    if (await this.can(user, 'service_requests:view')) {
      const response = await this.responseTimeItem(user.id);
      if (response) items.push(response);
    }

    const billing = await this.billingItem(user.id);
    if (billing) items.push(billing);

    const rank = { overdue: 0, late: 1, normal: 2 } as const;
    return items.sort((a, b) => {
      if (!a.count !== !b.count) return a.count ? -1 : 1;
      return rank[a.severity] - rank[b.severity];
    });
  }

  /**
   * Lo que el usuario tiene en marcha como cliente: pedidos y entregas en
   * camino, carrera en curso y solicitudes de servicio (con la confirmación
   * final que solo él puede dar). Todo es suyo, así que no pide permisos.
   */
  async getPersonal(userId: string): Promise<TodayItem[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, emailVerified: true },
    });

    const [orders, deliveries, rides, requests, completion] = await Promise.all(
      [
        // Los pedidos se enlazan por correo: solo si lo tiene verificado.
        user?.email && user.emailVerified
          ? this.prisma.order.count({
              where: {
                customerEmail: { equals: user.email, mode: 'insensitive' },
                status: {
                  in: [
                    'PENDING',
                    'CONFIRMED',
                    'PREPARING',
                    'READY',
                    'OUT_FOR_DELIVERY',
                  ],
                },
              },
            })
          : Promise.resolve(0),
        this.prisma.delivery.findMany({
          where: {
            customerUserId: userId,
            status: { in: ['ASSIGNED', 'PICKING_UP', 'IN_TRANSIT'] },
          },
          select: { id: true },
          take: 5,
        }),
        this.prisma.ride.findMany({
          where: {
            passengerId: userId,
            status: { in: ['PENDING', 'ACCEPTED', 'IN_PROGRESS'] },
          },
          select: { id: true, serviceType: true },
          take: 5,
        }),
        this.prisma.serviceRequest.count({
          where: {
            requesterId: userId,
            status: {
              in: [
                'SEEN',
                'CONTACTED',
                'SCHEDULED',
                'PREPARING',
                'ON_THE_WAY',
                'IN_PROGRESS',
                'PAUSED',
                'AWAITING_DELIVERY',
              ],
            },
          },
        }),
        this.oldestOf(
          'serviceRequest',
          { requesterId: userId, status: 'COMPLETION_PENDING' },
          'updatedAt'
        ),
      ]
    );

    const item = (
      key: string,
      label: string,
      hint: string,
      count: number,
      to: string,
      extra: Partial<TodayItem> = {}
    ): TodayItem => ({
      key,
      label,
      hint,
      count,
      oldestAt: null,
      to,
      severity: 'normal',
      waiting: false,
      ...extra,
    });

    const items: TodayItem[] = [
      item(
        'orders',
        'Pedidos en curso',
        'Compras que todavía no llegan',
        orders,
        '/my-orders'
      ),
      item(
        'deliveries',
        'Entregas en camino',
        'Ten a la mano tu código de entrega',
        deliveries.length,
        deliveries.length === 1
          ? `/delivery-tracking/${deliveries[0].id}`
          : '/my-orders'
      ),
      item(
        'rides',
        'Carrera en curso',
        rides.some((r) => r.serviceType === 'FREIGHT')
          ? 'Tu código de entrega del envío está en Carreras'
          : 'Sigue tu viaje en Carreras',
        rides.length,
        '/rides'
      ),
      item(
        'requests',
        'Solicitudes de servicio en marcha',
        'Proveedores atendiendo lo que pediste',
        requests,
        '/service-requests'
      ),
      item(
        'completion',
        'Confirma que te cumplieron',
        'El proveedor marcó el trabajo como terminado y espera tu confirmación',
        completion.count,
        '/service-requests',
        {
          oldestAt: completion.oldest?.toISOString() ?? null,
          waiting: true,
          severity: ageSeverity(completion.oldest, DAY, 3 * DAY),
        }
      ),
    ];

    const rank = { overdue: 0, late: 1, normal: 2 } as const;
    // Solo lo que tiene algo en marcha: un cliente sin actividad no necesita
    // una lista de ceros.
    const active = items
      .filter((i) => i.count > 0)
      .sort((a, b) => rank[a.severity] - rank[b.severity]);
    const shortcuts = (
      await Promise.all([this.reorderItem(userId), this.rerequestItem(userId)])
    ).filter((i): i is TodayItem => !!i);
    return [...active, ...shortcuts];
  }

  /**
   * Atajo para repetir la última compra: lleva a la tienda del comercio al
   * que le compró (solo si ese comercio tiene tienda pública y el pedido no
   * se canceló).
   */
  private async reorderItem(userId: string): Promise<TodayItem | null> {
    const last = await this.prisma.catalogOrder.findFirst({
      where: { requesterId: userId, status: { not: 'CANCELLED' } },
      orderBy: { createdAt: 'desc' },
      select: { commerceId: true, commerceName: true },
    });
    if (!last) return null;
    const store = await this.prisma.commerce.findUnique({
      where: { id: last.commerceId },
      select: { slug: true },
    });
    if (!store?.slug) return null;
    return {
      key: 'reorder',
      label: 'Pedir de nuevo',
      hint: `Tu última compra fue en ${last.commerceName}`,
      count: 1,
      oldestAt: null,
      to: `/loja/${store.slug}`,
      severity: 'normal',
      waiting: false,
      metric: '↻',
    };
  }

  /**
   * Atajo para pedir otra vez el último servicio: lleva a su página pública
   * si el servicio sigue publicado y su proveedor activo.
   */
  private async rerequestItem(userId: string): Promise<TodayItem | null> {
    const last = await this.prisma.serviceRequest.findFirst({
      where: { requesterId: userId, status: { not: 'CANCELLED' } },
      orderBy: { createdAt: 'desc' },
      select: { serviceId: true, serviceName: true },
    });
    if (!last) return null;
    const service = await this.prisma.service.findFirst({
      where: {
        id: last.serviceId,
        status: 'ACTIVE',
        user: { isActive: true },
      },
      select: { id: true },
    });
    if (!service) return null;
    return {
      key: 'rerequest',
      label: 'Pedir el servicio otra vez',
      hint: `Tu última solicitud fue «${last.serviceName}»`,
      count: 1,
      oldestAt: null,
      to: `/servicio/${service.id}`,
      severity: 'normal',
      waiting: false,
      metric: '↻',
    };
  }

  /**
   * Cuánto tarda el proveedor en atender una solicitud nueva (promedio de sus
   * últimas respuestas de los últimos 30 días). Es aproximado: toma la última
   * actualización de estado de solicitudes que siguen en la etapa de primer
   * contacto. Sin datos suficientes no se muestra: un promedio de una sola
   * solicitud engaña.
   */
  private async responseTimeItem(userId: string): Promise<TodayItem | null> {
    const since = new Date(Date.now() - 30 * DAY);
    const rows = await this.prisma.serviceRequest.findMany({
      where: {
        providerId: userId,
        createdAt: { gte: since },
        status: { in: ['SEEN', 'CONTACTED'] },
        statusUpdatedAt: { not: null },
      },
      select: { createdAt: true, statusUpdatedAt: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    if (rows.length < 3) return null;
    const avgMs =
      rows.reduce(
        (sum, r) =>
          sum +
          Math.max(0, r.statusUpdatedAt!.getTime() - r.createdAt.getTime()),
        0
      ) / rows.length;
    const hours = avgMs / HOUR;
    const metric =
      hours < 1
        ? `${Math.max(1, Math.round(avgMs / 60_000))} min`
        : hours < 48
          ? `${Math.round(hours)} h`
          : `${Math.round(hours / 24)} d`;
    return {
      key: 'responseTime',
      label: 'Tu tiempo de respuesta',
      hint:
        hours >= 12
          ? 'Respondes tarde: los clientes eligen a quien contesta primero'
          : `Promedio de tus últimas ${rows.length} solicitudes`,
      count: rows.length,
      oldestAt: null,
      to: '/service-requests',
      severity: ageSeverity(new Date(Date.now() - avgMs), 12 * HOUR, 2 * DAY),
      waiting: false,
      metric,
    };
  }

  /** Estado de cuenta semanal: lo que debe a la plataforma y cuándo vence. */
  private async billingItem(userId: string): Promise<TodayItem | null> {
    const open = await this.prisma.sellerStatement.findMany({
      where: { sellerUserId: userId, status: { in: [...ACTIVE_STATEMENTS] } },
      orderBy: { dueAt: 'asc' },
      select: { dueAt: true, status: true },
    });
    if (!open.length) return null;
    const next = open[0];
    const days = Math.ceil((next.dueAt.getTime() - Date.now()) / DAY);
    const suspended = open.some((s) => s.status === 'SUSPENDED');
    const overdue = suspended || open.some((s) => s.status === 'OVERDUE');
    let hint: string;
    if (suspended) {
      hint = 'Tus publicaciones están pausadas hasta que pagues';
    } else if (days < 0) {
      hint = `Venció hace ${-days} ${-days === 1 ? 'día' : 'días'}`;
    } else if (days === 0) {
      hint = 'Vence hoy';
    } else {
      hint = `Vence en ${days} ${days === 1 ? 'día' : 'días'}`;
    }
    return {
      key: 'billing',
      label: 'Estado de cuenta por pagar',
      hint,
      count: open.length,
      oldestAt: next.dueAt.toISOString(),
      to: '/billing',
      severity: overdue ? 'overdue' : days <= 2 ? 'late' : 'normal',
      waiting: false,
    };
  }
}
