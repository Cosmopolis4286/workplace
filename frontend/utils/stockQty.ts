// Stock con decimales (kg, litros). La API guarda un entero (`stock`) más la
// parte ya vendida de la unidad en curso (`stockFraction`, 0 ≤ x < 1): lo
// disponible de verdad es stock − stockFraction. Todo lo que muestra o compara
// existencias debe pasar por aquí, o un producto con 0,5 kg se ve como 1.

export interface StockLike {
  stock: number
  stockFraction?: number | string | null
}

const round3 = (n: number) => Math.round(n * 1000) / 1000

/** Cantidad realmente disponible (nunca negativa). */
export function availableStock(p: StockLike): number {
  const fraction = Number(p.stockFraction ?? 0)
  return Math.max(0, round3(p.stock - (Number.isFinite(fraction) ? fraction : 0)))
}

/** «12,5» o «3»: sin ceros de más, con coma decimal. */
export function formatQty(n: number): string {
  return n.toLocaleString('es-VE', { maximumFractionDigits: 3 })
}

/** Disponible con su unidad cuando no es «unidad»: «12,5 kg», «3». */
export function formatStock(p: StockLike & { unit?: string | null }): string {
  const qty = formatQty(availableStock(p))
  return isWholeUnit(p.unit) ? qty : `${qty} ${p.unit}`
}

/** Unidades de medida: admiten decimales (12,5 kg). Todo lo demás (unidad, paquete, caja...) se cuenta en enteros. */
const MEASURE_UNITS = new Set([
  'kg', 'kilo', 'kilos', 'kilogramo', 'kilogramos',
  'g', 'gr', 'gramo', 'gramos',
  'lb', 'libra', 'libras',
  'l', 'lt', 'litro', 'litros',
  'ml', 'mililitro', 'mililitros',
  'm', 'metro', 'metros', 'cm',
])

/** Se cuenta en enteros: «unidad», «paquete», «caja»... Solo las medidas admiten decimales. */
export function isWholeUnit(unit: string | null | undefined): boolean {
  const u = (unit ?? 'unidad').trim().toLowerCase()
  return !MEASURE_UNITS.has(u)
}

export type StockLevel = 'out' | 'low' | 'ok'

/** Agotado / bajo / bien, comparando lo disponible con el mínimo. */
export function stockLevel(p: StockLike & { minStock: number }): StockLevel {
  const available = availableStock(p)
  if (available <= 0) return 'out'
  return available <= p.minStock ? 'low' : 'ok'
}
