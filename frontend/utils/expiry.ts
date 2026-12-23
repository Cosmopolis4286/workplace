// Vencimientos de productos: el día se guarda como inicio del día de Caracas
// (UTC-4 todo el año) y se muestra/edita como AAAA-MM-DD.

const CARACAS_OFFSET_MS = 4 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
export const SOON_DAYS = 3

/** Día de Caracas (AAAA-MM-DD) de un instante ISO; '' si no hay o no es válido. */
export function ymdFromIso(iso: string | null | undefined): string {
  if (!iso) return ''
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ''
  return new Date(t - CARACAS_OFFSET_MS).toISOString().slice(0, 10)
}

export type ExpiryState = 'EXPIRED' | 'SOON' | 'OK'

/** Días que faltan (0 = último día, negativo = ya venció) y estado. null si no hay fecha. */
export function expiryOf(iso: string | null | undefined, now: Date = new Date()): { daysLeft: number; state: ExpiryState } | null {
  const ymd = ymdFromIso(iso)
  if (!ymd) return null
  const today = ymdFromIso(now.toISOString())
  const daysLeft = Math.round((Date.parse(`${ymd}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS)
  return { daysLeft, state: daysLeft < 0 ? 'EXPIRED' : daysLeft <= SOON_DAYS ? 'SOON' : 'OK' }
}

export function expiryLabel(daysLeft: number): string {
  if (daysLeft < 0) return daysLeft === -1 ? 'Venció ayer' : `Venció hace ${-daysLeft} días`
  if (daysLeft === 0) return 'Vence hoy'
  return daysLeft === 1 ? 'Vence mañana' : `Vence en ${daysLeft} días`
}

export const LOSS_REASONS: { value: string; label: string }[] = [
  { value: 'EXPIRED', label: 'Se venció' },
  { value: 'SPOILED', label: 'Se echó a perder' },
  { value: 'DAMAGED', label: 'Se dañó o se rompió' },
  { value: 'OTHER', label: 'Otro motivo' },
]

export function lossReasonLabel(reason: string): string {
  return LOSS_REASONS.find(r => r.value === reason)?.label ?? reason
}
