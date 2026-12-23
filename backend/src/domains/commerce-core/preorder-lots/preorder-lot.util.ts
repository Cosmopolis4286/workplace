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
