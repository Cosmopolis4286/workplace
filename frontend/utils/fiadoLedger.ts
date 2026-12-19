/**
 * Orden y etiquetas del libro de fiados: lo que más urge cobrar va primero y
 * se ve cuándo fue el último recordatorio, para no insistir de más.
 */
export interface FiadoRowLike {
  balanceUsd: number
  maxDaysOverdue?: number
}

const DAY_MS = 86_400_000

/** Primero los vencidos (el atraso más largo arriba); luego, por saldo. No muta la entrada. */
export function sortForCollection<T extends FiadoRowLike>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
    const da = a.maxDaysOverdue ?? 0
    const db = b.maxDaysOverdue ?? 0
    if ((da > 0) !== (db > 0)) return da > 0 ? -1 : 1
    if (da !== db) return db - da
    return b.balanceUsd - a.balanceUsd
  })
}

/** "Recordado hoy" / "Recordado hace 3 días"; null si nunca se le recordó. */
export function reminderAgeLabel(iso: string | null | undefined, now: number = Date.now()): string | null {
  if (!iso) return null
  const days = Math.max(0, Math.floor((now - new Date(iso).getTime()) / DAY_MS))
  if (days === 0) return 'Recordado hoy'
  return days === 1 ? 'Recordado ayer' : `Recordado hace ${days} días`
}

/** Se le recordó hace menos de `withinDays`: conviene esperar antes de insistir. */
export function wasRemindedRecently(
  iso: string | null | undefined,
  withinDays = 2,
  now: number = Date.now(),
): boolean {
  if (!iso) return false
  return now - new Date(iso).getTime() < withinDays * DAY_MS
}
