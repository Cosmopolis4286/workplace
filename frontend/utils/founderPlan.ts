/** Estado del plan fundador tal como lo devuelve GET /platform-fees/founders/me. */
export type FounderStatus =
  | { isFounder: false }
  | { isFounder: true; expiresAt: string; rate: number }

const DAY_MS = 24 * 60 * 60 * 1000

/** Días completos que le quedan al plan; 0 si ya venció. */
export function founderDaysLeft(expiresAt: string, now: number = Date.now()): number {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / DAY_MS))
}

/** Texto del aviso al dueño; vacío si no es fundador vigente. */
export function founderBannerText(status: FounderStatus | null, now: number = Date.now()): string {
  if (!status || !status.isFounder) return ''
  const days = founderDaysLeft(status.expiresAt, now)
  if (days === 0) return ''
  const rate = status.rate === 0 ? '0 % de comisión' : `${status.rate} % de comisión`
  const when = days === 1 ? 'termina mañana' : `quedan ${days} días`
  return `Plan fundador: ${rate} en todas tus ventas (${when}).`
}

/** Cupos libres del programa (nunca negativo). */
export function founderSlotsLeft(limit: number, used: number): number {
  return Math.max(0, limit - used)
}
