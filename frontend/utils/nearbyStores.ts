// «Tiendas cerca» de Descubrir: cómo se muestra la distancia a cada tienda.
// El backend devuelve metros redondeados a 100 m (nunca coordenadas).

export interface NearbyStore {
  id: string
  name: string
  slug: string | null
  type: string | null
  storeLogo: string | null
  avgRating: number | null
  reviewsCount: number
  openNow: boolean | null
  distanceMeters: number | null
  etaMinutes: number
  delivery: {
    mode: 'PLATFORM' | 'OWN' | 'NONE'
    fromFee: number | null
    pickup: boolean
    prepMinutes: number | null
    deliveryMinutes: number | null
  }
  productCount: number
}

/** «a 300 m», «a 1,2 km»; vacío si no se conoce (el comprador no guardó su ubicación). */
export function distanceLabel(meters: number | null | undefined): string {
  if (meters == null || !Number.isFinite(meters) || meters < 0) return ''
  if (meters < 100) return 'a menos de 100 m'
  if (meters < 1000) return `a ${Math.round(meters / 100) * 100} m`
  const km = meters / 1000
  return `a ${km < 10 ? km.toFixed(1).replace('.', ',') : Math.round(km)} km`
}
