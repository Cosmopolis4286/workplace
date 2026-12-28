import { caracasYmd } from '../../../common/utils/caracas-date.util';
import type { ServiceRequestModality } from '../services/dto/create-service-request.dto';

/** Cuántos días hacia adelante se puede pedir una fecha. */
export const MAX_DAYS_AHEAD = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

/** `YYYY-MM-DD` de hoy (Caracas) más `days` días. */
export function ymdPlusDays(now: Date, days: number): string {
  return caracasYmd(new Date(now.getTime() + days * DAY_MS));
}

function validYmd(y: number, m: number, d: number): string | null {
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (
    probe.getUTCFullYear() !== y ||
    probe.getUTCMonth() !== m - 1 ||
    probe.getUTCDate() !== d
  ) {
    return null;
  }
  return probe.toISOString().slice(0, 10);
}

/**
 * La fecha que escribió la persona: «hoy», «mañana», «pasado mañana» o
 * «DD/MM» / «DD-MM» / «DD/MM/AAAA». Devuelve `YYYY-MM-DD` (calendario de
 * Caracas) o null si no se entiende, ya pasó o está a más de 90 días.
 * Sin año, un día que ya pasó se toma del año siguiente.
 */
export function parseServiceDate(raw: string, now: Date): string | null {
  const text = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  let ymd: string | null = null;
  if (text === 'hoy') ymd = ymdPlusDays(now, 0);
  else if (text === 'manana') ymd = ymdPlusDays(now, 1);
  else if (text === 'pasado manana') ymd = ymdPlusDays(now, 2);
  else {
    const m = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?$/.exec(text);
    if (!m) return null;
    const today = ymdPlusDays(now, 0);
    const day = Number(m[1]);
    const month = Number(m[2]);
    if (m[3]) {
      ymd = validYmd(Number(m[3]), month, day);
    } else {
      const year = Number(today.slice(0, 4));
      ymd = validYmd(year, month, day);
      if (ymd && ymd < today) ymd = validYmd(year + 1, month, day);
    }
  }
  if (!ymd) return null;
  const today = ymdPlusDays(now, 0);
  if (ymd < today || ymd > ymdPlusDays(now, MAX_DAYS_AHEAD)) return null;
  return ymd;
}

/** «lunes 5 de enero» a partir de `YYYY-MM-DD`. */
export function formatServiceDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('es-VE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

/**
 * La modalidad de la solicitud según lo que ofrece el servicio: solo
 * presencial → presencial; solo remoto → remoto; cualquier otro caso → ANY.
 */
export function modalityFor(
  modalities: ServiceRequestModality[] | string[] | null | undefined
): 'IN_PERSON' | 'REMOTE' | 'ANY' {
  const set = new Set((modalities ?? []).filter((m) => m !== 'ANY'));
  if (set.size === 1 && set.has('IN_PERSON')) return 'IN_PERSON';
  if (set.size === 1 && set.has('REMOTE')) return 'REMOTE';
  return 'ANY';
}
