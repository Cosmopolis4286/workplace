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

/** Zona horaria con la que se cuentan los días y meses de la plataforma. */
export const CARACAS_TIME_ZONE = 'America/Caracas';

/**
 * Instante (UTC) en que empieza el día de Caracas de `now`, desplazado
 * `dayOffset` días (0 = hoy, -1 = ayer). Sirve para "completados hoy" sin
 * contar lo cerrado anoche (que en UTC ya es hoy).
 */
export function caracasDayStart(now: Date = new Date(), dayOffset = 0): Date {
  const [y, m, d] = caracasYmd(now).split('-').map(Number);
  return new Date(
    Date.UTC(y, m - 1, d + dayOffset, 0, 0, 0) + CARACAS_OFFSET_MS
  );
}

/**
 * Instante (UTC) en que empieza el mes de Caracas de `now`, desplazado
 * `monthOffset` meses (0 = este mes, -1 = el anterior). Una venta entregada a
 * las 8 pm del 30 de noviembre ya es 1 de diciembre en UTC: con el mes del
 * servidor se contaba en el mes equivocado y los "ingresos del mes" de quien
 * cierra de noche no cuadraban con su caja.
 */
export function caracasMonthStart(
  now: Date = new Date(),
  monthOffset = 0
): Date {
  const [y, m] = caracasYmd(now).split('-').map(Number);
  // Date.UTC normaliza meses fuera de rango (mes 0 → diciembre del año anterior).
  return new Date(Date.UTC(y, m - 1 + monthOffset, 1) + CARACAS_OFFSET_MS);
}

/**
 * Hora del día (0-23) en Caracas de un instante. Con `getHours()` (hora del
 * servidor, UTC) un pedido de las 12:00 locales salía a las 16:00 y la hora
 * pico del negocio aparecía corrida 4 horas.
 */
export function caracasHour(instant: Date): number {
  return new Date(instant.getTime() - CARACAS_OFFSET_MS).getUTCHours();
}

/**
 * Inicio (00:00) del día de Caracas que corresponde a `value` (`YYYY-MM-DD`
 * o fecha ISO). `null` si no es una fecha válida. Para filtros "desde".
 */
export function caracasDayStartOf(value: string): Date | null {
  const ymd = caracasYmdOf(value);
  return ymd ? caracasDateTime(ymd) : null;
}

/**
 * Último instante (23:59:59.999) del día de Caracas de `value`. Para filtros
 * "hasta": `dateTo + 'T23:59:59'` (hora del servidor, UTC) cortaba 4 horas
 * antes de que terminara el día del negocio.
 */
export function caracasDayEndOf(value: string): Date | null {
  const start = caracasDayStartOf(value);
  return start ? new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1) : null;
}
