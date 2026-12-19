// Presentación de los indicadores del piloto (sin lógica de red).

export interface PilotWeek {
  weekStart: string
  requests: number
  measurable: number
  respondedIn24h: number
  respondedPct: number | null
  views?: number
  contacts?: number
  contactPct?: number | null
}

export interface PilotTargets {
  requestsPerWeek?: number
  respondedPct?: number
  updatedPct?: number
  contactPct?: number
}

export interface PilotHistoryPoint {
  weekStart: string
  published: number
  withCatalog: number
  updatedThisWeek: number
  updatedPct: number | null
}

export type GoalState = 'none' | 'nodata' | 'met' | 'below'

/** Estado de una cifra frente a su meta (mayor o igual = lograda). */
export function goalState(value: number | null | undefined, target: number | undefined): GoalState {
  if (target === undefined || target === null) return 'none'
  if (value === null || value === undefined) return 'nodata'
  return value >= target ? 'met' : 'below'
}

export function goalText(state: GoalState, target: number | undefined, unit = ''): string {
  if (state === 'none') return ''
  const meta = `Meta: ${target}${unit}`
  if (state === 'nodata') return `${meta} · sin datos`
  return state === 'met' ? `${meta} · lograda` : `${meta} · por debajo`
}

/** Promedio semanal de solicitudes del período (para compararlo con la meta). */
export function avgRequestsPerWeek(weeks: PilotWeek[]): number {
  if (!weeks.length) return 0
  return Math.round(weeks.reduce((n, w) => n + w.requests, 0) / weeks.length)
}

/** Convierte lo escrito en un campo de meta: vacío = sin meta, inválido = undefined. */
export function parseTarget(raw: string, max: number): number | null | undefined {
  const t = raw.trim()
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 && n <= max ? n : undefined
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
