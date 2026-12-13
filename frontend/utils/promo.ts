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

/** ISO de la API → valor de <input type="datetime-local"> (hora local). */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Valor de datetime-local → ISO para la API, o null si está vacío o es inválido. */
export function fromLocalInput(local: string | null | undefined): string | null {
  if (!local) return null
  const d = new Date(local)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** Una oferta necesita fecha de fin futura. */
export function offerEndMissing(compareAtPrice: Money, local: string | null | undefined, now = Date.now()): boolean {
  if (normalizeCompareAtPrice(compareAtPrice) === null) return false
  const iso = fromLocalInput(local)
  return iso === null || new Date(iso).getTime() <= now
}
