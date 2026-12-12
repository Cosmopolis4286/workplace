// Ofertas: el dueño deja el precio real en `price` y, opcionalmente, un precio
// anterior (`compareAtPrice`) solo para mostrarlo tachado con su % de descuento.
// Lógica pura: la usan las tarjetas, la página del producto y el formulario.
type Money = number | string | null | undefined

function toNumber(value: Money): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/** El precio anterior si realmente hay oferta (es mayor que el precio actual). */
export function previousPrice(price: Money, compareAtPrice: Money): number | null {
  const p = toNumber(price)
  const c = toNumber(compareAtPrice)
  if (p === null || c === null || c <= p) return null
  return c
}

/** Porcentaje de descuento entero (mínimo 1), o null si no hay oferta. */
export function discountPercent(price: Money, compareAtPrice: Money): number | null {
  const c = previousPrice(price, compareAtPrice)
  const p = toNumber(price)
  if (c === null || p === null) return null
  return Math.max(1, Math.round((1 - p / c) * 100))
}

/** Valor del formulario → lo que se envía: vacío o 0 significa "sin oferta". */
export function normalizeCompareAtPrice(value: Money): number | null {
  const n = toNumber(value)
  return n === null || n <= 0 ? null : n
}
