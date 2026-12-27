export interface LoyaltyCard {
  commerceId: string
  commerceName?: string
  slug?: string | null
  reward: string
  stamps: number
  required: number
  remaining: number
  canRedeem: boolean
}

/** Una línea clara del avance: «4 de 10 sellos · te faltan 6». */
export function loyaltyProgressText(card: Pick<LoyaltyCard, 'stamps' | 'required' | 'remaining' | 'canRedeem'>): string {
  if (card.canRedeem) return `¡Tarjeta completa! (${card.required} de ${card.required})`
  const left = card.remaining
  return `${card.stamps} de ${card.required} sellos · te ${left === 1 ? 'falta 1' : `faltan ${left}`}`
}

/** Porcentaje de la barra, entre 0 y 100. */
export function loyaltyPercent(card: Pick<LoyaltyCard, 'stamps' | 'required'>): number {
  if (!card.required) return 0
  return Math.max(0, Math.min(100, Math.round((card.stamps / card.required) * 100)))
}
