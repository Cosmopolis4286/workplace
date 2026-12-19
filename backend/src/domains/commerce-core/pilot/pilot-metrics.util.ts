// Cálculos puros del panel del piloto (sin acceso a datos, fáciles de probar).

export const RESPONSE_WINDOW_HOURS = 24;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export interface PilotRequestInput {
  createdAt: Date;
  providerId: string;
  history: { changedBy: string | null; newStatus: string; createdAt: Date }[];
}

/** Lunes 00:00 UTC de la semana de `d` (clave estable de agrupación). */
export function weekStart(d: Date): Date {
  const day = (d.getUTCDay() + 6) % 7; // lunes = 0
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day)
  );
}

/**
 * Horas hasta la primera respuesta del prestador: su primer cambio de estado
 * hacia algo distinto de PENDING. Los cambios automáticos (changedBy null) o de
 * otra persona no cuentan como respuesta.
 */
export function firstResponseHours(r: PilotRequestInput): number | null {
  const first = r.history
    .filter((h) => h.changedBy === r.providerId && h.newStatus !== 'PENDING')
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0];
  if (!first) return null;
  return Math.max(
    0,
    (first.createdAt.getTime() - r.createdAt.getTime()) / HOUR_MS
  );
}

export interface WeekBucket {
  weekStart: string;
  requests: number;
  /** Solicitudes ya evaluables: respondidas o con más de 24 h de antigüedad. */
  measurable: number;
  respondedIn24h: number;
  /** null cuando todavía no hay solicitudes evaluables. */
  respondedPct: number | null;
}

export function buildWeeklyBuckets(
  requests: PilotRequestInput[],
  weeks: number,
  now = new Date()
): WeekBucket[] {
  const current = weekStart(now).getTime();
  const buckets = new Map<number, WeekBucket>();
  for (let i = weeks - 1; i >= 0; i--) {
    const start = current - i * 7 * DAY_MS;
    buckets.set(start, {
      weekStart: new Date(start).toISOString().slice(0, 10),
      requests: 0,
      measurable: 0,
      respondedIn24h: 0,
      respondedPct: null,
    });
  }
  for (const r of requests) {
    const b = buckets.get(weekStart(r.createdAt).getTime());
    if (!b) continue;
    b.requests++;
    const hours = firstResponseHours(r);
    const aged =
      now.getTime() - r.createdAt.getTime() > RESPONSE_WINDOW_HOURS * HOUR_MS;
    if (hours !== null || aged) b.measurable++;
    if (hours !== null && hours <= RESPONSE_WINDOW_HOURS) b.respondedIn24h++;
  }
  for (const b of buckets.values()) {
    b.respondedPct = b.measurable
      ? Math.round((b.respondedIn24h / b.measurable) * 100)
      : null;
  }
  return [...buckets.values()];
}

export interface PilotTotals {
  requests: number;
  measurable: number;
  respondedIn24h: number;
  respondedPct: number | null;
}

export function totalsOf(buckets: WeekBucket[]): PilotTotals {
  const t = buckets.reduce(
    (a, b) => ({
      requests: a.requests + b.requests,
      measurable: a.measurable + b.measurable,
      respondedIn24h: a.respondedIn24h + b.respondedIn24h,
    }),
    { requests: 0, measurable: 0, respondedIn24h: 0 }
  );
  return {
    ...t,
    respondedPct: t.measurable
      ? Math.round((t.respondedIn24h / t.measurable) * 100)
      : null,
  };
}
