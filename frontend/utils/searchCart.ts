// Carrito de /search guardado en el navegador. Aquí solo la lectura segura:
// el contenido de localStorage puede estar viejo, corrupto o manipulado, así que
// se valida cada línea y se descarta lo que no cuadre en vez de romper la página.

export const SEARCH_CART_KEY = 'workplace_search_cart_v1'
/** Pasado este tiempo los precios guardados ya no son de fiar. */
export const SEARCH_CART_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
export const SEARCH_CART_MAX_QTY = 99

export interface StoredCartProduct {
  id: string
  price: number
  commerce: { id: string; name: string }
}

export interface StoredCartItem<P extends StoredCartProduct = StoredCartProduct> {
  product: P
  quantity: number
}

export function serializeSearchCart(items: StoredCartItem[], now = Date.now()): string {
  return JSON.stringify({ savedAt: now, items })
}

export function parseSearchCart(raw: string | null, now = Date.now()): StoredCartItem[] {
  if (!raw) return []
  try {
    const data = JSON.parse(raw)
    if (!data || typeof data !== 'object' || !Array.isArray(data.items)) return []
    if (typeof data.savedAt !== 'number' || now - data.savedAt > SEARCH_CART_MAX_AGE_MS) return []

    const seen = new Set<string>()
    const result: StoredCartItem[] = []
    for (const item of data.items) {
      const p = item?.product
      const q = Number(item?.quantity)
      if (
        !p ||
        typeof p.id !== 'string' ||
        !p.id ||
        seen.has(p.id) ||
        typeof p.price !== 'number' ||
        !Number.isFinite(p.price) ||
        typeof p.commerce?.id !== 'string' ||
        !p.commerce.id ||
        !Number.isFinite(q) ||
        q < 1
      ) continue
      seen.add(p.id)
      result.push({
        product: p,
        quantity: Math.min(Math.floor(q), SEARCH_CART_MAX_QTY),
      })
    }
    return result
  } catch {
    return []
  }
}
