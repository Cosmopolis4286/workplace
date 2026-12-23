import { BadRequestException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { mul, sum, toNumber } from '../../../common/money/money';

export const MAX_ITEMS = 20;
export const MAX_OPEN_PER_USER = 50;
export const DEFAULT_VALID_DAYS = 7;
export const MAX_VALID_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface QuoteItem {
  name: string;
  quantity: number;
  unitPrice: number;
}

/** Enlace imposible de adivinar: 144 bits aleatorios, seguros para una URL. */
export function newQuoteToken(): string {
  return randomBytes(18).toString('base64url');
}

/** Total con aritmética decimal, redondeado al centavo. */
export function quoteTotal(items: readonly QuoteItem[]): number {
  return toNumber(
    sum(items.map((i) => mul(i.quantity, i.unitPrice))).toDecimalPlaces(2)
  );
}

export function validateItems(items: readonly QuoteItem[]) {
  if (items.length === 0 || items.length > MAX_ITEMS) {
    throw new BadRequestException(
      `El presupuesto debe tener entre 1 y ${MAX_ITEMS} líneas`
    );
  }
  if (quoteTotal(items) <= 0) {
    throw new BadRequestException(
      'El total del presupuesto debe ser mayor a 0'
    );
  }
}

/** Fecha límite: `days` desde `now`, entre 1 y MAX_VALID_DAYS (por defecto 7). */
export function validUntilFrom(days: number | undefined, now = new Date()) {
  const d = Math.min(MAX_VALID_DAYS, Math.max(1, days ?? DEFAULT_VALID_DAYS));
  return new Date(now.getTime() + d * DAY_MS);
}

export type QuoteView =
  'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED';

/** Un presupuesto pendiente cuya fecha pasó se ve como vencido, sin necesitar un cron. */
export function viewStatus(
  q: { status: string; validUntil: Date },
  now = new Date()
): QuoteView {
  if (q.status === 'PENDING' && q.validUntil.getTime() < now.getTime()) {
    return 'EXPIRED';
  }
  return q.status as QuoteView;
}
