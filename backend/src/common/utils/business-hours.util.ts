import { BadRequestException } from '@nestjs/common';

/**
 * Horario de atención estructurado del comercio (/loja/:slug). Se guarda como
 * JSON: una zona horaria IANA y, por día, hasta 3 franjas HH:MM (24 h). Una
 * franja con cierre menor que la apertura cruza la medianoche (p. ej. 18:00 →
 * 02:00). Un día sin franjas está cerrado. Una semana sin ninguna franja se
 * guarda como `null` (sin horario estructurado).
 */

export const WEEK_DAYS = [
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
  'sun',
] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];

export interface TimeRange {
  open: string;
  close: string;
}

export interface BusinessHours {
  timezone: string;
  days: Record<WeekDay, TimeRange[]>;
}

export const DEFAULT_TIMEZONE = 'America/Caracas';
const MAX_RANGES_PER_DAY = 3;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

function toMinutes(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function normalizeBusinessHours(raw: unknown): BusinessHours | null {
  if (raw === null || raw === undefined) return null;
  const invalid = (msg: string) =>
    new BadRequestException(`Horario de atención no válido: ${msg}`);
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw invalid('formato incorrecto');
  }
  const input = raw as { timezone?: unknown; days?: unknown };

  let timezone = DEFAULT_TIMEZONE;
  if (input.timezone !== undefined && input.timezone !== null) {
    if (
      typeof input.timezone !== 'string' ||
      input.timezone.length > 64 ||
      !isValidTimezone(input.timezone)
    ) {
      throw invalid('zona horaria desconocida');
    }
    timezone = input.timezone;
  }

  if (
    !input.days ||
    typeof input.days !== 'object' ||
    Array.isArray(input.days)
  ) {
    throw invalid('faltan los días');
  }
  const rawDays = input.days as Record<string, unknown>;
  for (const key of Object.keys(rawDays)) {
    if (!(WEEK_DAYS as readonly string[]).includes(key)) {
      throw invalid(`día desconocido "${key.slice(0, 10)}"`);
    }
  }

  const days = {} as Record<WeekDay, TimeRange[]>;
  let total = 0;
  for (const day of WEEK_DAYS) {
    const list = rawDays[day] ?? [];
    if (!Array.isArray(list)) throw invalid('las franjas deben ser una lista');
    if (list.length > MAX_RANGES_PER_DAY) {
      throw invalid(`máximo ${MAX_RANGES_PER_DAY} franjas por día`);
    }
    const ranges: TimeRange[] = list.map((item) => {
      const r = item as { open?: unknown; close?: unknown };
      if (
        !r ||
        typeof r.open !== 'string' ||
        typeof r.close !== 'string' ||
        !TIME.test(r.open) ||
        !TIME.test(r.close)
      ) {
        throw invalid('las horas deben tener formato HH:MM (24 h)');
      }
      if (r.open === r.close) {
        throw invalid('la apertura y el cierre no pueden coincidir');
      }
      return { open: r.open, close: r.close };
    });
    ranges.sort((a, b) => toMinutes(a.open) - toMinutes(b.open));
    // Sin solapes dentro del día (una franja nocturna ocupa hasta medianoche
    // en su propio día; su resto cae en el día siguiente y no se compara).
    for (let i = 1; i < ranges.length; i++) {
      const prev = ranges[i - 1];
      const prevEnd =
        toMinutes(prev.close) <= toMinutes(prev.open)
          ? 24 * 60
          : toMinutes(prev.close);
      if (toMinutes(ranges[i].open) < prevEnd) {
        throw invalid('hay franjas que se solapan');
      }
    }
    days[day] = ranges;
    total += ranges.length;
  }

  return total === 0 ? null : { timezone, days };
}
