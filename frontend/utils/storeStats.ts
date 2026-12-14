// Presentación de las estadísticas de "Mi tienda": comparación con el periodo
// anterior y textos. Aparte del componente para poder probarla.

export interface StoreDelta {
  /** 'up' | 'down' | 'flat' | 'new' (antes no había nada con qué comparar). */
  dir: 'up' | 'down' | 'flat' | 'new'
  label: string
}

/** Cambio porcentual de `current` frente a `previous`, listo para mostrar. */
export function storeDelta(current: number, previous: number): StoreDelta | null {
  if (current === 0 && previous === 0) return null
  if (previous === 0) return { dir: 'new', label: 'Nuevo' }
  const pct = Math.round(((current - previous) / previous) * 100)
  if (pct === 0) return { dir: 'flat', label: '0 %' }
  return pct > 0
    ? { dir: 'up', label: `+${pct} %` }
    : { dir: 'down', label: `${pct} %`.replace('-', '−') }
}

export const STATS_PERIODS = [
  { days: 7, label: '7 días' },
  { days: 30, label: '30 días' },
  { days: 90, label: '90 días' },
] as const

/** «3,2 de cada 100 visitas piden». Sin visitas no hay tasa. */
export function conversionText(pct: number | null): string {
  if (pct === null) return 'Sin visitas todavía'
  return `${String(pct).replace('.', ',')} pedidos por cada 100 visitas`
}
