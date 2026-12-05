/**
 * Fechas y horas de Venezuela. Caracas es UTC-4 todo el año (sin horario de
 * verano) y el servidor corre en UTC: armar una fecha con `setHours` o
 * compararla con "hoy" usando la hora del servidor la corre hasta un día.
 */
const CARACAS_OFFSET_MS = 4 * 60 * 60 * 1000;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Fecha de calendario (YYYY-MM-DD) en Caracas de un instante. */
export function caracasYmd(instant: Date): string {
  return new Date(instant.getTime() - CARACAS_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

/**
 * Día de Caracas que corresponde a lo que mandó el cliente: un `YYYY-MM-DD`
 * es ese mismo día; una fecha con hora (ISO) es el día de Caracas de ese
 * instante.
 */
export function caracasYmdOf(value: string): string | null {
  if (DATE_ONLY.test(value)) {
    const probe = new Date(`${value}T00:00:00Z`);
    return Number.isNaN(probe.getTime()) ? null : value;
  }
  const instant = new Date(value);
  return Number.isNaN(instant.getTime()) ? null : caracasYmd(instant);
}

/** El instante `YYYY-MM-DD` + `HH:mm` (o 00:00) en hora de Caracas. */
export function caracasDateTime(date: string, time?: string | null): Date {
  const ymd = caracasYmdOf(date);
  if (!ymd) throw new Error('Fecha inválida');
  return new Date(`${ymd}T${time || '00:00'}:00-04:00`);
}

/** ¿El día pedido es hoy o posterior, según el calendario de Caracas? */
export function isTodayOrFutureInCaracas(
  value: string,
  now: Date = new Date()
): boolean {
  const ymd = caracasYmdOf(value);
  return ymd !== null && ymd >= caracasYmd(now);
}
