// Presentación de los indicadores del piloto (sin lógica de red).

export interface PilotWeek {
  weekStart: string
  requests: number
  measurable: number
  respondedIn24h: number
  respondedPct: number | null
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** «14 dic» a partir de una fecha ISO (YYYY-MM-DD), sin zonas horarias. */
export function weekLabel(iso: string): string {
  const [, m, d] = iso.split('-').map(Number)
  if (!m || !d || m < 1 || m > 12) return iso
  return `${d} ${MONTHS[m - 1]}`
}

export function pctText(pct: number | null | undefined): string {
  return pct === null || pct === undefined ? 'Sin datos' : `${pct}%`
}

/** Alto de la barra (0–100) para mostrar el % respondido; sin datos = 0. */
export function barHeight(pct: number | null | undefined): number {
  if (pct === null || pct === undefined) return 0
  return Math.max(0, Math.min(100, pct))
}

/** Variación de solicitudes entre las dos últimas semanas completas, o null. */
export function requestsTrend(weeks: PilotWeek[]): number | null {
  if (weeks.length < 2) return null
  const prev = weeks[weeks.length - 2]!.requests
  const cur = weeks[weeks.length - 1]!.requests
  return prev === 0 ? null : Math.round(((cur - prev) / prev) * 100)
}
