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

export interface QueueRowLike extends FiadoRowLike {
  customer: { id: string; phone?: string | null } | null
  lastRemindedAt?: string | null
}

/**
 * Cola de cobro: clientes con fiado vencido a quienes aún no se les recordó
 * hace poco, con el atraso más largo primero. WhatsApp no permite enviar en
 * lote: la cola abre un chat a la vez, desde el WhatsApp del comercio.
 */
export function collectionQueue<T extends QueueRowLike>(
  rows: readonly T[],
  now: number = Date.now(),
  withinDays = 2,
): T[] {
  return sortForCollection(
    rows.filter(r =>
      r.customer
      && (r.maxDaysOverdue ?? 0) > 0
      && r.balanceUsd > 0
      && !wasRemindedRecently(r.lastRemindedAt, withinDays, now),
    ),
  )
}
