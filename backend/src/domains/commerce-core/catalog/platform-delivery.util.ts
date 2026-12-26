import { BadRequestException } from '@nestjs/common';

export interface DeliveryZoneFee {
  name: string;
  fee: number;
}

/** Zonas válidas guardadas en CommerceSettings.deliveryZones (Json). */
export function parseZones(raw: unknown): DeliveryZoneFee[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (z): z is DeliveryZoneFee =>
      !!z && typeof z.name === 'string' && typeof z.fee === 'number'
  );
}

/**
 * Lo que gana el repartidor: la tarifa de la zona elegida. Aunque el comprador
 * tenga envío gratis (pedido grande), el repartidor gana su tarifa y la cubre
 * el comercio; por eso no se usa el `deliveryFee` del pedido.
 */
export function driverPayFor(
  zones: DeliveryZoneFee[],
  zoneName: string | null
): number {
  const wanted = zoneName?.trim().toLowerCase();
  const zone = zones.find((z) => z.name.trim().toLowerCase() === wanted);
  if (!zone || zone.fee <= 0) {
    throw new BadRequestException(
      'La zona de este pedido no tiene una tarifa para el repartidor'
    );
  }
  return Math.round(zone.fee * 100) / 100;
}

/**
 * Texto del envío para el repartidor: qué lleva y qué gana. El cliente ya pagó
 * el envío dentro de su pedido (al local), así que el repartidor no cobra nada
 * en la puerta: su pago lo hace el local.
 */
export function rideNotes(opts: {
  orderCode: string;
  items: number;
  driverPay: number;
}): string {
  return `Pedido de comida #${opts.orderCode} · ${opts.items} producto(s). Ganas ${opts.driverPay.toFixed(2)}, que te paga el local. No cobres nada al cliente.`;
}

/** Estados de un envío de la plataforma, en palabras para el comprador. */
export const PLATFORM_DELIVERY_LABEL: Record<string, string> = {
  PENDING: 'Buscando repartidor',
  ACCEPTED: 'Repartidor asignado',
  IN_PROGRESS: 'En camino',
  COMPLETED: 'Entregado',
  CANCELLED: 'Cancelado',
};
