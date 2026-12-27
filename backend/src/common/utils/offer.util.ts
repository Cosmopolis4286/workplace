// Ofertas de producto: el dueño deja `price` como precio real y, opcionalmente,
// `compareAtPrice` como precio anterior (solo informativo).
type Money = number | string | { toString(): string } | null | undefined;

const MIN_NOTIFIABLE_DISCOUNT_PCT = 10;

function toNumber(value: Money): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value.toString());
  return Number.isFinite(n) ? n : null;
}

/** Descuento entero (mínimo 1), o null si el precio anterior no es mayor. */
export function offerDiscountPercent(
  price: Money,
  compareAtPrice: Money
): number | null {
  const p = toNumber(price);
  const c = toNumber(compareAtPrice);
  if (p === null || c === null || c <= p || c <= 0) return null;
  return Math.max(1, Math.round((1 - p / c) * 100));
}

/**
 * ¿Esta edición ABRE una oferta que vale la pena avisar? Solo si antes no había
 * oferta y ahora hay una con un descuento real (>= 10%): retocar o extender una
 * oferta que ya existía no avisa de nuevo.
 */
export function startsNotifiableOffer(
  prev: { price: Money; compareAtPrice: Money } | null,
  next: { price: Money; compareAtPrice: Money }
): boolean {
  const nextPct = offerDiscountPercent(next.price, next.compareAtPrice);
  if (nextPct === null || nextPct < MIN_NOTIFIABLE_DISCOUNT_PCT) return false;
  if (!prev) return true;
  return offerDiscountPercent(prev.price, prev.compareAtPrice) === null;
}

/**
 * Bajada real del precio de venta entre dos versiones del producto, en %
 * entero; null si no bajó o la baja es menor a 10% (retoques de centavos no
 * avisan). Es lo que le importa a quien guardó el producto como favorito.
 */
export function priceDropPercent(
  prevPrice: Money,
  nextPrice: Money
): number | null {
  const prev = toNumber(prevPrice);
  const next = toNumber(nextPrice);
  if (prev === null || next === null || prev <= 0 || next < 0 || next >= prev) {
    return null;
  }
  const pct = Math.round((1 - next / prev) * 100);
  return pct >= MIN_NOTIFIABLE_DISCOUNT_PCT ? pct : null;
}
