// Red de comida de Casacoima: cómo se muestra cada negocio en /comida.

export interface DeliveryOffer {
  mode: 'PLATFORM' | 'OWN' | 'NONE'
  fromFee: number | null
  pickup: boolean
  prepMinutes: number | null
  deliveryMinutes: number | null
}

/** Una línea por negocio: quién reparte y desde cuánto, o solo retiro. */
export function deliveryLine(offer: DeliveryOffer | null | undefined, money: (n: number) => string): string {
  if (!offer) return ''
  const fee = offer.fromFee != null ? (offer.fromFee > 0 ? `desde ${money(offer.fromFee)}` : 'gratis') : ''
  if (offer.mode === 'PLATFORM') return `🛵 Reparto por WorkPlace${fee ? ` · ${fee}` : ''}`
  if (offer.mode === 'OWN') return `🛵 Reparto propio${fee ? ` · ${fee}` : ''}`
  return offer.pickup ? '🏪 Solo retiro en el local' : ''
}

/** Tiempo estimado: preparación (+ entrega si hay reparto). */
export function etaLabel(offer: DeliveryOffer | null | undefined): string {
  if (!offer?.prepMinutes) return ''
  const total = offer.prepMinutes + (offer.mode !== 'NONE' ? (offer.deliveryMinutes ?? 0) : 0)
  return `~${total} min`
}

/** Abiertos primero (los de horario desconocido, después); el resto conserva el orden. */
export function openFirst<T extends { openNow: boolean | null }>(items: readonly T[]): T[] {
  const rank = (b: T) => (b.openNow === true ? 0 : b.openNow === null ? 1 : 2)
  return items.map((b, i) => ({ b, i })).sort((a, z) => rank(a.b) - rank(z.b) || a.i - z.i).map(x => x.b)
}
