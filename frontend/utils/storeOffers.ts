// "Mismo producto en otras tiendas" (/search): resumen para la tarjeta y filas
// comparables para el detalle, como la comparación de iFood o Uber Eats.

import { getOpenStatus, parseBusinessHours, type OpenStatus } from './businessHours'
import { buildDeliveryChips, type StoreDeliverySettings } from './storeDelivery'

export interface OffersSummary {
  count: number
  minPrice: number
}

export interface StoreOffer {
  productId: string
  price: number
  unit: string | null
  image: string | null
  commerce: {
    id: string
    name: string
    slug: string | null
    city: string | null
    rating: number | null
    reviewsCount: number
    businessHours?: unknown
    openNow?: boolean | null
    settings?: StoreDeliverySettings | null
  }
}

export interface OfferRow {
  offer: StoreOffer
  status: OpenStatus | null
  delivery: string
  /** Más barata de las abiertas (o de todas si ninguna está abierta). */
  cheapest: boolean
  /** Menor tiempo de entrega entre las que lo informan. */
  fastest: boolean
}

/** Texto de la tarjeta: "Otra tienda desde $2" / "Otras 3 tiendas desde $2". */
export function offersLabel(summary: OffersSummary | null | undefined, money: (n: number) => string): string {
  if (!summary || summary.count < 1) return ''
  const stores = summary.count === 1 ? 'Otra tienda' : `Otras ${summary.count} tiendas`
  return `${stores} desde ${money(summary.minPrice)}`
}

/** ¿Alguna otra tienda lo vende más barato que esta? */
export function isCheaperElsewhere(price: number, summary: OffersSummary | null | undefined): boolean {
  return !!summary && summary.count > 0 && summary.minPrice < price
}

export function buildOfferRows(
  offers: readonly StoreOffer[],
  money: (n: number) => string,
  now: Date = new Date(),
): OfferRow[] {
  const rows = offers.map((offer) => {
    const status = getOpenStatus(parseBusinessHours(offer.commerce.businessHours), now)
    const delivery = buildDeliveryChips(offer.commerce.settings, money)
      .filter(c => c.key === 'delivery' || c.key === 'free' || c.key === 'eta')
      .slice(0, 2)
      .map(c => c.text)
      .join(' · ')
    return { offer, status, delivery }
  })

  // Barata: entre las abiertas (o sin horario); si todas están cerradas, entre todas.
  const open = rows.filter(r => r.status?.open !== false)
  const pool = open.length ? open : rows
  const minPrice = pool.length ? Math.min(...pool.map(r => r.offer.price)) : null

  const etas = rows
    .map(r => Number(r.offer.commerce.settings?.avgDeliveryTime ?? 0))
    .filter(n => n > 0)
  const minEta = etas.length > 1 ? Math.min(...etas) : null

  return rows.map(r => ({
    ...r,
    cheapest: minPrice !== null && pool.includes(r) && r.offer.price === minPrice,
    fastest: minEta !== null && Number(r.offer.commerce.settings?.avgDeliveryTime ?? 0) === minEta,
  }))
}
