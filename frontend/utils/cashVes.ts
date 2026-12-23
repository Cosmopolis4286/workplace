// Arqueo del efectivo en bolívares: se cuenta aparte del de dólares.

export const formatBs = (n: number): string =>
  `Bs ${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Diferencia contado − esperado, sin ruido de centavos. null si no se contó. */
export function vesDifference(counted: number | string | null | undefined, expected: number | string | null | undefined): number | null {
  if (counted === null || counted === undefined || counted === '') return null
  const c = Number(counted)
  if (!Number.isFinite(c)) return null
  return Math.round((c - Number(expected ?? 0)) * 100) / 100
}

export function vesDifferenceLabel(diff: number | null): string {
  if (diff === null) return ''
  if (diff === 0) return 'Los bolívares cuadran exactamente.'
  return diff > 0 ? `Sobrante de ${formatBs(diff)}` : `Faltante de ${formatBs(Math.abs(diff))}`
}
