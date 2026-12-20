import { BadRequestException } from '@nestjs/common';
import { mul, sum, toNumber } from '../../../common/money/money';

/** Una venta anotada sin señal puede llegar con días de retraso, pero no meses. */
export const MAX_SALE_AGE_DAYS = 30;
const DAY_MS = 86_400_000;

export interface SaleLine {
  name: string;
  quantity: number;
  unitPrice: number;
  productId?: string;
}

/** Líneas ligadas a un producto del catálogo con cantidad positiva. */
function linked(items: SaleLine[]) {
  return items.filter((i) => !!i.productId && i.quantity > 0);
}

/** Líneas de cantidad entera: bajan el stock directamente. */
export function stockLines(
  items: SaleLine[]
): { productId: string; quantity: number }[] {
  return linked(items)
    .filter((i) => Number.isInteger(i.quantity))
    .map((i) => ({ productId: i.productId as string, quantity: i.quantity }));
}

/** Líneas por fracción (kilos, litros): se acumulan en `stockFraction`. */
export function fractionalLines(
  items: SaleLine[]
): { productId: string; quantity: number }[] {
  return linked(items)
    .filter((i) => !Number.isInteger(i.quantity))
    .map((i) => ({ productId: i.productId as string, quantity: i.quantity }));
}

/** Total con aritmética decimal: sin errores de punto flotante. */
export function saleTotal(items: SaleLine[]): number {
  return toNumber(
    sum(items.map((i) => mul(i.quantity, i.unitPrice))).toDecimalPlaces(2)
  );
}

/**
 * Hora de la venta aceptada: la que mandó el dispositivo, sin pasarse del
 * futuro (se recorta a «ahora») y sin ser más vieja que MAX_SALE_AGE_DAYS.
 */
export function resolveSoldAt(raw: string | undefined, now = new Date()): Date {
  if (!raw) return now;
  const at = new Date(raw);
  if (Number.isNaN(at.getTime())) {
    throw new BadRequestException('Fecha de venta inválida');
  }
  if (now.getTime() - at.getTime() > MAX_SALE_AGE_DAYS * DAY_MS) {
    throw new BadRequestException(
      `La venta tiene más de ${MAX_SALE_AGE_DAYS} días; ya no se puede registrar`
    );
  }
  // Un reloj adelantado no puede poner la venta en el futuro.
  return at.getTime() > now.getTime() ? now : at;
}
