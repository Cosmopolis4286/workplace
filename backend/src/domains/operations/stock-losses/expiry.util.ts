import {
  caracasDayStartOf,
  caracasYmd,
} from '../../../common/utils/caracas-date.util';

export const SOON_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

/** `YYYY-MM-DD` (o ISO) → el día de Caracas guardado como su inicio. null si no es una fecha. */
export function parseExpiry(value: string | null | undefined) {
  if (value === null) return null;
  if (value === undefined || value === '') return undefined;
  return caracasDayStartOf(value) ?? undefined;
}

export type ExpiryState = 'EXPIRED' | 'SOON' | 'OK';

/**
 * Un producto vence el día marcado: ese día todavía se puede vender, al día
 * siguiente ya no. `daysLeft` es 0 el último día y negativo si ya venció.
 */
export function expiryInfo(expiresAt: Date, now = new Date()) {
  const a = Date.parse(`${caracasYmd(expiresAt)}T00:00:00Z`);
  const b = Date.parse(`${caracasYmd(now)}T00:00:00Z`);
  const daysLeft = Math.round((a - b) / DAY_MS);
  const state: ExpiryState =
    daysLeft < 0 ? 'EXPIRED' : daysLeft <= SOON_DAYS ? 'SOON' : 'OK';
  return { daysLeft, state };
}

/** Lo que cuesta la merma: cantidad × costo unitario, al centavo. */
export function lossCostUsd(quantity: number, unitCostUsd: number): number {
  return Math.round(quantity * unitCostUsd * 100) / 100;
}
