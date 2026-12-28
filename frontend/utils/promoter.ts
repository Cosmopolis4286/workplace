export type LinkStatus = 'PENDING' | 'ACTIVE' | 'REVOKED' | 'EXPIRED'

export interface StatusInfo {
  label: string
  /** Clases de color del distintivo. */
  tone: string
  hint: string
}

const DAY_MS = 24 * 60 * 60 * 1000

export function linkStatusInfo(status: LinkStatus): StatusInfo {
  switch (status) {
    case 'ACTIVE':
      return { label: 'Autorizado', tone: 'bg-green-100 text-green-800', hint: 'El dueño te autorizó a administrar su catálogo.' }
    case 'PENDING':
      return { label: 'Falta el consentimiento', tone: 'bg-amber-100 text-amber-800', hint: 'Hasta que el dueño confirme, no puedes cambiar nada.' }
    case 'EXPIRED':
      return { label: 'Autorización vencida', tone: 'bg-gray-100 text-gray-700', hint: 'Pide al dueño que te autorice de nuevo.' }
    default:
      return { label: 'Sin acceso', tone: 'bg-gray-100 text-gray-700', hint: 'El acceso fue retirado.' }
  }
}

/** Días completos que le quedan a una autorización; null si no tiene fecha. */
export function linkDaysLeft(expiresAt: string | null | undefined, now: number = Date.now()): number | null {
  if (!expiresAt) return null
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / DAY_MS))
}

export function linkExpiryLabel(expiresAt: string | null | undefined, now: number = Date.now()): string {
  const days = linkDaysLeft(expiresAt, now)
  if (days === null) return ''
  if (days === 0) return 'vence hoy'
  if (days === 1) return 'vence mañana'
  return `vence en ${days} días`
}

/** El código de confirmación son exactamente 6 dígitos. */
export function isValidConsentCode(code: string): boolean {
  return /^\d{6}$/.test(code.trim())
}

/** Precio válido para el catálogo: número finito y no negativo. */
export function parsePrice(value: string | number): number | null {
  if (typeof value === 'string' && value.trim() === '') return null
  const n = typeof value === 'number' ? value : Number(value.replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
}

/** Misma regla que el registro: 8+ caracteres con mayúsculas, minúsculas y números. */
export function isStrongPassword(value: string): boolean {
  return value.length >= 8 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value)
}

export interface ActivityRow {
  reverted: boolean
  revertible: boolean
}

/** Texto del estado de un cambio en la línea de tiempo del dueño. */
export function activityState(row: ActivityRow): 'reverted' | 'revertible' | 'fixed' {
  if (row.reverted) return 'reverted'
  return row.revertible ? 'revertible' : 'fixed'
}

/** Qué significa cada alerta de uso, para que un admin sepa qué mirar. */
export function alertHint(code: string): string {
  switch (code) {
    case 'HIGH_VOLUME':
      return 'Muchos cambios en un día. Revisa que no sea una carga masiva por error.'
    case 'NIGHT_ACTIVITY':
      return 'Cambios de madrugada (hora de Venezuela). Puede ser normal, pero conviene confirmarlo.'
    case 'EXTREME_PRICE_CHANGE':
      return 'Precios multiplicados o divididos por 5 o más. Puede ser un error de digitación.'
    default:
      return 'Uso inusual: revisa la actividad de este promotor.'
  }
}

/** Una autorización se considera "por vencer" cuando quedan estos días o menos. */
export const EXPIRING_SOON_DAYS = 14

interface AttentionLink {
  status: LinkStatus
  expiresAt: string | null
}

/** Qué pide atención en un negocio: 0 vencida/sin acceso, 1 falta consentimiento, 2 por vencer, 3 al día. */
function attentionRank(l: AttentionLink, now: number): number {
  if (l.status === 'EXPIRED') return 0
  if (l.status === 'PENDING') return 1
  if (l.status === 'ACTIVE') {
    const days = linkDaysLeft(l.expiresAt, now)
    return days !== null && days <= EXPIRING_SOON_DAYS ? 2 : 3
  }
  return 4
}

/** Ordena para que arriba queden los negocios que el promotor debe atender ya. */
export function sortLinksByAttention<T extends AttentionLink>(links: readonly T[], now: number = Date.now()): T[] {
  return [...links].sort((a, b) => {
    const diff = attentionRank(a, now) - attentionRank(b, now)
    if (diff !== 0) return diff
    return (linkDaysLeft(a.expiresAt, now) ?? Infinity) - (linkDaysLeft(b.expiresAt, now) ?? Infinity)
  })
}

/** Conteos para el resumen de "Mis negocios". */
export function linkSummary(links: readonly AttentionLink[], now: number = Date.now()) {
  let pending = 0
  let expiringSoon = 0
  let expired = 0
  for (const l of links) {
    const rank = attentionRank(l, now)
    if (rank === 0) expired++
    else if (rank === 1) pending++
    else if (rank === 2) expiringSoon++
  }
  return { pending, expiringSoon, expired }
}

/** Frase corta del resumen; vacía si todo está al día. */
export function linkSummaryText(summary: { pending: number; expiringSoon: number; expired: number }): string {
  const parts: string[] = []
  if (summary.pending) parts.push(`${summary.pending} esperando el código del dueño`)
  if (summary.expiringSoon) parts.push(`${summary.expiringSoon} por vencer`)
  if (summary.expired) parts.push(`${summary.expired} vencidos`)
  return parts.join(' · ')
}
