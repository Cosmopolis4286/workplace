import { BadRequestException } from '@nestjs/common';
import { PreorderLotStatus } from '@prisma/client';
import { mul, sum, toNumber } from '../../../common/money/money';

// Reglas puras del lote: se prueban sin base de datos.

// Un lote solo avanza hacia adelante; cancelar es posible hasta que llega.
const TRANSITIONS: Record<PreorderLotStatus, PreorderLotStatus[]> = {
  OPEN: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['IN_TRANSIT', 'CANCELLED'],
  IN_TRANSIT: ['ARRIVED', 'CANCELLED'],
  ARRIVED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

export function canTransition(
  from: PreorderLotStatus,
  to: PreorderLotStatus
): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Al llegar la fecha de corte: se hace el viaje solo si se juntó el mínimo. */
export function decideCutoff(
  requestedKg: number,
  minKg: number
): 'CONFIRM' | 'CANCEL' {
  return requestedKg >= minKg ? 'CONFIRM' : 'CANCEL';
}

/** ¿La lectura se pasó del máximo de temperatura? Sin máximo, nunca. */
export function tempOutOfRange(
  tempC: number,
  maxTempC: number | null | undefined
): boolean {
  if (maxTempC === null || maxTempC === undefined) return false;
  return tempC > maxTempC;
}

interface PricedItem {
  requestedKg: number;
  finalKg: number | null;
  unitPrice: number;
}

/** Kilos que cuentan de un ítem: lo ajustado/entregado, o lo reservado. */
export function effectiveKg(item: Pick<PricedItem, 'requestedKg' | 'finalKg'>) {
  return item.finalKg ?? item.requestedKg;
}

/** Total del pedido en la moneda del lote (usa kilos finales si ya existen). */
export function orderTotal(items: PricedItem[]): number {
  return toNumber(sum(items.map((i) => mul(effectiveKg(i), i.unitPrice))));
}

/** Adelanto que el comprador paga directo al organizador. */
export function depositAmount(total: number, depositPct: number): number {
  return toNumber(mul(total, depositPct / 100));
}

/**
 * Revisa los renglones de una reserva contra los productos del lote: que sean
 * del lote, sin repetir y con el mínimo por producto. Devuelve los productos
 * por id y los kilos pedidos en total.
 */
export function checkReservationItems<
  P extends { id: string; name: string; minOrderKg: unknown },
>(products: P[], items: { productId: string; kg: number }[]) {
  const byId = new Map(products.map((p) => [p.id, p]));
  const seen = new Set<string>();
  for (const item of items) {
    const product = byId.get(item.productId);
    if (!product) {
      throw new BadRequestException('Hay un producto que no es de este lote');
    }
    if (seen.has(item.productId)) {
      throw new BadRequestException('Hay productos repetidos en el pedido');
    }
    seen.add(item.productId);
    if (item.kg < Number(product.minOrderKg)) {
      throw new BadRequestException(
        `El mínimo de "${product.name}" es ${Number(product.minOrderKg)} kg`
      );
    }
  }
  return { byId, requested: items.reduce((n, i) => n + i.kg, 0) };
}

/**
 * Teléfono para contactar a un invitado: solo dígitos, con prefijo de país.
 * 0414… (11 dígitos) y 414… (10) se toman como Venezuela (58). null si no es
 * un número creíble.
 */
export function normalizePhone(raw: string): string | null {
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = `58${d.slice(1)}`;
  else if (d.length === 10) d = `58${d}`;
  return d.length >= 11 && d.length <= 15 ? d : null;
}
