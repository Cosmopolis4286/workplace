// Presentación de las señales de confianza y de la frescura del catálogo.
// Cada señal es independiente: no se resumen en un «verificado» único.

export interface TrustSignals {
  phoneVerified: boolean
  identityVerified: boolean
  completedOperations: number
  hasHistory: boolean
}

export interface TrustBadge {
  key: 'phone' | 'identity' | 'history'
  label: string
  /** Qué significa y qué NO garantiza. */
  hint: string
}

export function trustBadges(trust?: TrustSignals | null): TrustBadge[] {
  if (!trust) return []
  const out: TrustBadge[] = []
  if (trust.phoneVerified) {
    out.push({
      key: 'phone',
      label: 'Teléfono confirmado',
      hint: 'Confirmó su número en WorkPlace. No garantiza el resultado de una operación.',
    })
  }
  if (trust.identityVerified) {
    out.push({
      key: 'identity',
      label: 'Identidad verificada',
      hint: 'La plataforma revisó su identidad. No evalúa la calidad de su trabajo.',
    })
  }
  if (trust.hasHistory) {
    out.push({
      key: 'history',
      label: `${trust.completedOperations} operaciones completadas`,
      hint: 'Operaciones cerradas dentro de WorkPlace.',
    })
  }
  return out
}

/** «hoy», «ayer», «hace 3 días», «hace 2 semanas»… */
export function daysAgoLabel(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return ''
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000)
  if (Number.isNaN(days) || days < 0) return ''
  if (days === 0) return 'hoy'
  if (days === 1) return 'ayer'
  if (days < 14) return `hace ${days} días`
  if (days < 60) return `hace ${Math.floor(days / 7)} semanas`
  return `hace ${Math.floor(days / 30)} meses`
}

/** Texto de frescura del catálogo; con `stale` pide confirmar antes de ir. */
export function catalogFreshnessLabel(
  iso: string | null | undefined,
  stale: boolean,
  now = new Date(),
): { text: string; stale: boolean } | null {
  const ago = daysAgoLabel(iso, now)
  if (!ago) return null
  return {
    text: stale
      ? `Catálogo actualizado ${ago}: confirma la disponibilidad antes de ir`
      : `Catálogo actualizado ${ago}`,
    stale,
  }
}
