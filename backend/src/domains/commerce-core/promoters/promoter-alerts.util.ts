/**
 * Señales de uso anómalo de un promotor, calculadas sobre su auditoría. No
 * bloquean nada: le dicen a un admin dónde mirar. Los umbrales son del piloto
 * (pocos promotores, un negocio por vez) y están aquí para ajustarlos fácil.
 */
export const HIGH_VOLUME_PER_DAY = 150;
export const NIGHT_ACTIONS_PER_WEEK = 10;
export const EXTREME_PRICE_CHANGES_PER_WEEK = 3;
export const EXTREME_PRICE_RATIO = 5;
/** Venezuela está en UTC-4 todo el año. */
const VE_OFFSET_HOURS = -4;
const NIGHT_START_HOUR = 0;
const NIGHT_END_HOUR = 5;

export type PromoterAlertCode =
  'HIGH_VOLUME' | 'NIGHT_ACTIVITY' | 'EXTREME_PRICE_CHANGE';

export interface PromoterAlert {
  code: PromoterAlertCode;
  label: string;
  count: number;
}

export interface ActionLogInput {
  promoterId: string;
  createdAt: Date;
  kind?: string | null;
  before?: { price?: number | string } | null;
  after?: { price?: number | string } | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function venezuelaHour(at: Date): number {
  return (at.getUTCHours() + 24 + VE_OFFSET_HOURS) % 24;
}

function isExtremePriceChange(log: ActionLogInput): boolean {
  if (log.kind !== 'product_updated') return false;
  const before = Number(log.before?.price);
  const after = Number(log.after?.price);
  if (!Number.isFinite(before) || !Number.isFinite(after) || before <= 0) {
    return false;
  }
  const ratio = after / before;
  return ratio >= EXTREME_PRICE_RATIO || ratio <= 1 / EXTREME_PRICE_RATIO;
}

/** Alertas por promotor sobre la última semana de acciones. */
export function detectPromoterAlerts(
  logs: ActionLogInput[],
  now: Date = new Date()
): Map<string, PromoterAlert[]> {
  const weekAgo = now.getTime() - 7 * DAY_MS;
  const dayAgo = now.getTime() - DAY_MS;
  const byPromoter = new Map<string, ActionLogInput[]>();
  for (const log of logs) {
    if (log.createdAt.getTime() < weekAgo) continue;
    byPromoter.set(log.promoterId, [
      ...(byPromoter.get(log.promoterId) ?? []),
      log,
    ]);
  }

  const result = new Map<string, PromoterAlert[]>();
  for (const [promoterId, list] of byPromoter) {
    const alerts: PromoterAlert[] = [];
    const lastDay = list.filter((l) => l.createdAt.getTime() >= dayAgo).length;
    if (lastDay >= HIGH_VOLUME_PER_DAY) {
      alerts.push({
        code: 'HIGH_VOLUME',
        label: `${lastDay} cambios en las últimas 24 horas`,
        count: lastDay,
      });
    }
    const night = list.filter((l) => {
      const h = venezuelaHour(l.createdAt);
      return h >= NIGHT_START_HOUR && h < NIGHT_END_HOUR;
    }).length;
    if (night >= NIGHT_ACTIONS_PER_WEEK) {
      alerts.push({
        code: 'NIGHT_ACTIVITY',
        label: `${night} cambios de madrugada (0:00 a 5:00) esta semana`,
        count: night,
      });
    }
    const extreme = list.filter(isExtremePriceChange).length;
    if (extreme >= EXTREME_PRICE_CHANGES_PER_WEEK) {
      alerts.push({
        code: 'EXTREME_PRICE_CHANGE',
        label: `${extreme} cambios de precio de 5× o más esta semana`,
        count: extreme,
      });
    }
    if (alerts.length) result.set(promoterId, alerts);
  }
  return result;
}
