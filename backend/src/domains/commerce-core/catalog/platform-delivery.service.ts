import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { RideServiceType, RideStatus, RideVehicleType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  NOTIFICATIONS_FACADE,
  type NotificationsFacade,
} from '../../engagement/notifications/notifications.facade';
import {
  driverPayFor,
  parseZones,
  PLATFORM_DELIVERY_LABEL,
  rideNotes,
} from './platform-delivery.util';

/** Tope de avisos por pedido: evita inundar a todos los repartidores. */
const MAX_DRIVERS_NOTIFIED = 30;

/**
 * Reparto de la plataforma para comercios sin repartidor propio (típico de
 * comida preparada): el comercio pide el envío cuando el pedido está por salir
 * y lo toma un repartidor aprobado (el mismo flujo de /rides, tipo FREIGHT).
 * No toca dinero: el cliente paga el envío dentro de su pedido al local y el
 * local le paga al repartidor la tarifa de la zona.
 */
@Injectable()
export class PlatformDeliveryService {
  private readonly logger = new Logger(PlatformDeliveryService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATIONS_FACADE)
    private readonly notifications: NotificationsFacade
  ) {}

  async requestForOrder(orderId: string, commerceId: string) {
    const order = await this.prisma.catalogOrder.findUnique({
      where: { id: orderId },
    });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    if (order.commerceId !== commerceId) throw new ForbiddenException();
    if (order.status === 'CANCELLED' || order.status === 'CLOSED') {
      throw new BadRequestException('Este pedido ya no admite repartidor');
    }
    if (order.deliveryType !== 'HOME_DELIVERY' || !order.address?.trim()) {
      throw new BadRequestException(
        'Solo los pedidos a domicilio, con dirección, llevan repartidor'
      );
    }

    const commerce = await this.prisma.commerce.findUnique({
      where: { id: commerceId },
      select: {
        name: true,
        address: true,
        latitude: true,
        longitude: true,
        userId: true,
        settings: { select: { platformDelivery: true, deliveryZones: true } },
      },
    });
    if (!commerce?.settings?.platformDelivery) {
      throw new BadRequestException(
        'Activa «Repartidores de WorkPlace» en Configuración para usar este servicio'
      );
    }

    if (order.deliveryRideId) {
      const previous = await this.prisma.ride.findUnique({
        where: { id: order.deliveryRideId },
        select: { status: true },
      });
      if (previous && previous.status !== RideStatus.CANCELLED) {
        throw new BadRequestException(
          'Ya pediste un repartidor para este pedido'
        );
      }
    }

    const driverPay = driverPayFor(
      parseZones(commerce.settings.deliveryZones),
      order.deliveryZone
    );
    const code = order.id.slice(0, 6).toUpperCase();

    const ride = await this.prisma.ride.create({
      data: {
        serviceType: RideServiceType.FREIGHT,
        vehicleType: RideVehicleType.MOTORCYCLE,
        origin: commerce.address?.trim() || commerce.name,
        originLat: commerce.latitude ?? undefined,
        originLng: commerce.longitude ?? undefined,
        destination: [order.address, order.city].filter(Boolean).join(', '),
        price: driverPay,
        recipientName: order.buyerName,
        recipientPhone: order.buyerPhone,
        cargoDescription: `Pedido de ${order.commerceName}`,
        notes: rideNotes({
          orderCode: code,
          items: await this.prisma.catalogOrderItem.count({
            where: { orderId: order.id },
          }),
          driverPay,
        }),
        passengerId: commerce.userId,
      },
      select: { id: true },
    });
    await this.prisma.catalogOrder.update({
      where: { id: order.id },
      data: { deliveryRideId: ride.id },
    });

    this.notifyDrivers(commerce.name, order.city, driverPay).catch((err) =>
      this.logger.warn(`No se pudo avisar a los repartidores: ${err.message}`)
    );
    return { data: await this.describeOne(ride.id) };
  }

  /** Avisa a los repartidores de moto aprobados que hay un envío disponible. */
  private async notifyDrivers(
    commerceName: string,
    city: string | null,
    pay: number
  ) {
    const profiles = await this.prisma.rideDriverProfile.findMany({
      where: { status: 'APPROVED', vehicleType: RideVehicleType.MOTORCYCLE },
      select: { userId: true },
      take: MAX_DRIVERS_NOTIFIED,
      orderBy: { createdAt: 'asc' },
    });
    await Promise.allSettled(
      profiles.map((p) =>
        this.notifications.createForUser(
          p.userId,
          {
            type: 'ACTIVITY',
            title: 'Envío de comida disponible',
            message: `${commerceName}${city ? ` → ${city}` : ''} · ganas ${pay.toFixed(2)}`,
            link: '/rides',
          },
          { telegram: true }
        )
      )
    );
  }

  /** ¿El comercio tiene activado el reparto de la plataforma? */
  async isEnabled(commerceId: string): Promise<boolean> {
    const settings = await this.prisma.commerceSettings.findUnique({
      where: { commerceId },
      select: { platformDelivery: true },
    });
    return settings?.platformDelivery ?? false;
  }

  /** Agrega `platformDelivery` a cada pedido de una lista paginada. */
  async attach<T extends { deliveryRideId?: string | null }>(page: {
    data: T[];
  }) {
    const ids = page.data
      .map((o) => o.deliveryRideId)
      .filter((id): id is string => !!id);
    const rides = await this.describe(ids);
    return {
      ...page,
      data: page.data.map((o) => ({
        ...o,
        platformDelivery: o.deliveryRideId
          ? (rides.get(o.deliveryRideId) ?? null)
          : null,
      })),
    };
  }

  private async describeOne(rideId: string) {
    const map = await this.describe([rideId]);
    return map.get(rideId) ?? null;
  }

  /** Estado del envío (y repartidor, si ya hay) para listas de pedidos. */
  async describe(rideIds: string[]) {
    const out = new Map<
      string,
      {
        status: string;
        label: string;
        driverName: string | null;
        driverPhone: string | null;
      }
    >();
    if (rideIds.length === 0) return out;
    const rides = await this.prisma.ride.findMany({
      where: { id: { in: rideIds } },
      select: {
        id: true,
        status: true,
        driver: { select: { firstName: true, lastName: true, phone: true } },
      },
    });
    for (const r of rides) {
      out.set(r.id, {
        status: r.status,
        label: PLATFORM_DELIVERY_LABEL[r.status] ?? r.status,
        driverName: r.driver
          ? `${r.driver.firstName} ${r.driver.lastName}`.trim()
          : null,
        // El teléfono solo mientras el envío está en curso: después ya no hace falta.
        driverPhone:
          r.status === RideStatus.ACCEPTED ||
          r.status === RideStatus.IN_PROGRESS
            ? (r.driver?.phone ?? null)
            : null,
      });
    }
    return out;
  }
}
