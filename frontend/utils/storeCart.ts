// Carrito de la tienda pública (/loja/:slug): lógica pura, sin Vue ni storage,
// para poder probarla. El backend ya admite pedidos con varios productos
// (CreateCatalogOrderDto.items, hasta 30 líneas de 1–99 unidades); aquí solo se
// respetan los mismos topes. Los precios guardados son una estimación: el
// servidor recalcula con el precio vigente al crear el pedido.

export const MAX_CART_LINES = 30
export const MAX_LINE_QUANTITY = 99

export interface CartLine {
  productId: string
  name: string
  price: number
  image?: string | null
  isBundle?: boolean
  quantity: number
}

export interface CartProductInput {
  id: string
  name: string
  price: number | string
  image?: string | null
  isBundle?: boolean
}

function clampQuantity(q: number): number {
  const n = Math.floor(Number(q))
  if (!Number.isFinite(n)) return 1
  return Math.min(MAX_LINE_QUANTITY, Math.max(1, n))
}

/** Suma `quantity` a la línea del producto (o la crea). No supera los topes del backend. */
export function addToCart(lines: CartLine[], product: CartProductInput, quantity = 1): CartLine[] {
  const price = Number(product.price)
  if (!product.id || !Number.isFinite(price) || price < 0) return lines
  const existing = lines.find(l => l.productId === product.id)
  if (existing) {
    return lines.map(l =>
      l.productId === product.id
        ? { ...l, price, quantity: clampQuantity(l.quantity + quantity) }
        : l,
    )
  }
  if (lines.length >= MAX_CART_LINES) return lines
  return [
    ...lines,
    {
      productId: product.id,
      name: product.name,
      price,
      image: product.image ?? null,
      isBundle: !!product.isBundle,
      quantity: clampQuantity(quantity),
    },
  ]
}

/** Fija la cantidad de una línea; una cantidad menor a 1 la quita. */
export function setLineQuantity(lines: CartLine[], productId: string, quantity: number): CartLine[] {
  if (!Number.isFinite(Number(quantity)) || Math.floor(Number(quantity)) < 1) {
    return removeLine(lines, productId)
  }
  return lines.map(l => (l.productId === productId ? { ...l, quantity: clampQuantity(quantity) } : l))
}

export function removeLine(lines: CartLine[], productId: string): CartLine[] {
  return lines.filter(l => l.productId !== productId)
}

export function cartTotal(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + l.price * l.quantity, 0)
}

export function cartCount(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + l.quantity, 0)
}

/** Items en el formato que espera `POST /catalog/orders`. */
export function cartToOrderItems(lines: CartLine[]): { productId: string; quantity: number }[] {
  return lines.map(l => ({ productId: l.productId, quantity: l.quantity }))
}

/**
 * Lee un carrito guardado en el navegador. Lo guardado puede estar corrupto o
 * haber sido manipulado: se descarta lo que no tenga la forma esperada en vez de
 * confiar en ello.
 */
export function parseStoredCart(raw: string | null | undefined): CartLine[] {
  if (!raw) return []
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(data)) return []
  const seen = new Set<string>()
  const lines: CartLine[] = []
  for (const item of data) {
    if (!item || typeof item !== 'object') continue
    const l = item as Record<string, unknown>
    const price = Number(l.price)
    if (typeof l.productId !== 'string' || !l.productId || seen.has(l.productId)) continue
    if (typeof l.name !== 'string' || !Number.isFinite(price) || price < 0) continue
    seen.add(l.productId)
    lines.push({
      productId: l.productId,
      name: l.name.slice(0, 200),
      price,
      image: typeof l.image === 'string' ? l.image : null,
      isBundle: l.isBundle === true,
      quantity: clampQuantity(Number(l.quantity)),
    })
    if (lines.length >= MAX_CART_LINES) break
  }
  return lines
}
