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

export interface VisitRow {
  day: Date;
  storeViews: number;
  contactClicks: number;
}

export interface VisitBucket {
  views: number;
  contacts: number;
  /** Contactos sobre visitas; null si no hubo visitas. */
  contactPct: number | null;
}

const pctOf = (part: number, whole: number): number | null =>
  whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : null;

/** Visitas y contactos por semana (lunes), con las semanas vacías en cero. */
export function bucketVisits(
  rows: VisitRow[],
  weeks: number,
  now = new Date()
): Map<string, VisitBucket> {
  const current = weekStart(now).getTime();
  const out = new Map<string, VisitBucket>();
  for (let i = weeks - 1; i >= 0; i--) {
    const key = new Date(current - i * 7 * DAY_MS).toISOString().slice(0, 10);
    out.set(key, { views: 0, contacts: 0, contactPct: null });
  }
  for (const r of rows) {
    const b = out.get(weekStart(r.day).toISOString().slice(0, 10));
    if (!b) continue;
    b.views += r.storeViews;
    b.contacts += r.contactClicks;
  }
  for (const b of out.values()) b.contactPct = pctOf(b.contacts, b.views);
  return out;
}

export function visitTotals(buckets: Iterable<VisitBucket>): VisitBucket {
  let views = 0;
  let contacts = 0;
  for (const b of buckets) {
    views += b.views;
    contacts += b.contacts;
  }
  return { views, contacts, contactPct: pctOf(contacts, views) };
}

/** Clave estable de localidad para las fotos semanales ('' = todas). */
export function localityKey(locality: string | null | undefined): string {
  return (locality ?? '').trim().toLowerCase();
}

export interface PilotTargets {
  requestsPerWeek?: number | null;
  respondedPct?: number | null;
  updatedPct?: number | null;
  contactPct?: number | null;
}

export const TARGET_KEYS = [
  'requestsPerWeek',
  'respondedPct',
  'updatedPct',
  'contactPct',
] as const;

/** Solo los números válidos y no negativos; lo demás se ignora. */
export function sanitizeTargets(raw: unknown): PilotTargets {
  const out: PilotTargets = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const key of TARGET_KEYS) {
    const v = (raw as Record<string, unknown>)[key];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out[key] = v;
  }
  return out;
}
