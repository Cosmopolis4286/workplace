// Calculadoras del comerciante: viaje de compra, cotización y reposición.
// Lógica pura (sin red): funciona sin señal y se prueba sin navegador.
// Todo en dólares; la tasa en bolívares es solo una vista aparte.

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string }

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

/** Acepta «1,5» o «1.5»; vacío o inválido → null. */
export function parseNum(raw: string | number | null | undefined): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  if (raw === null || raw === undefined) return null
  const t = String(raw).trim().replace(',', '.')
  if (!t || !/^-?\d+(\.\d+)?$/.test(t)) return null
  return Number(t)
}

// ─── Viaje de compra ──────────────────────────────────────────────────────────

export interface TripInput {
  /** Kilos comprados en origen. */
  purchaseKg: number
  originPricePerKg: number
  /** % que se pierde entre origen y entrega (hielo derretido, descarte, peso). */
  shrinkPct: number
  /** Costos fijos del viaje, en USD. */
  freight: number
  ice: number
  fuelTolls: number
  labor: number
  other: number
  sellPricePerKg: number
  /** % del kilo vendible que realmente se vende (el resto se pierde). */
  sellThroughPct: number
  /** Comisión de pago o plataforma sobre lo vendido. */
  commissionPct: number
  /** Margen que se quiere ganar sobre el precio de venta. */
  targetMarginPct: number
}

export interface TripScenario {
  label: string
  profit: number
  marginPct: number | null
}

export interface TripOutput {
  soldKg: number
  productCost: number
  tripCost: number
  totalCost: number
  /** Costo por kilo que llega vendible (incluye producto, viaje y merma). */
  landedPerKg: number
  revenue: number
  profit: number
  marginPct: number | null
  /** Precio por kilo con el que no se gana ni se pierde. */
  breakEvenPricePerKg: number
  /** Kilos a comprar para no perder con este precio; null si nunca alcanza. */
  breakEvenKg: number | null
  /** Precio por kilo para ganar el margen buscado; null si no se puede. */
  suggestedPricePerKg: number | null
  scenarios: TripScenario[]
}

function validateTrip(i: TripInput): string | null {
  const nums = Object.values(i)
  if (nums.some(n => !isNum(n))) return 'Revisa los números: hay un campo vacío o inválido.'
  if (i.purchaseKg <= 0) return 'Indica cuántos kilos vas a comprar.'
  if ([i.originPricePerKg, i.freight, i.ice, i.fuelTolls, i.labor, i.other, i.sellPricePerKg].some(n => n < 0)) {
    return 'Los precios y costos no pueden ser negativos.'
  }
  if (i.shrinkPct < 0 || i.shrinkPct > 90) return 'La merma debe estar entre 0 % y 90 %.'
  if (i.sellThroughPct <= 0 || i.sellThroughPct > 100) return 'Lo que esperas vender debe estar entre 1 % y 100 %.'
  if (i.commissionPct < 0 || i.commissionPct > 50) return 'La comisión debe estar entre 0 % y 50 %.'
  if (i.targetMarginPct < 0 || i.targetMarginPct >= 90) return 'El margen buscado debe estar entre 0 % y 90 %.'
  return null
}

interface TripCore {
  soldKg: number
  productCost: number
  tripCost: number
  totalCost: number
  revenue: number
  profit: number
}

function tripCore(i: TripInput): TripCore {
  const soldKg = i.purchaseKg * (1 - i.shrinkPct / 100)
  const tripCost = i.freight + i.ice + i.fuelTolls + i.labor + i.other
  const productCost = i.purchaseKg * i.originPricePerKg
  const totalCost = productCost + tripCost
  const revenue = soldKg * (i.sellThroughPct / 100) * i.sellPricePerKg * (1 - i.commissionPct / 100)
  return { soldKg, productCost, tripCost, totalCost, revenue, profit: revenue - totalCost }
}

export function computeTrip(i: TripInput): Result<TripOutput> {
  const error = validateTrip(i)
  if (error) return { ok: false, error }

  const c = tripCore(i)
  const sellable = c.soldKg * (i.sellThroughPct / 100)
  const net = 1 - i.commissionPct / 100
  const landedPerKg = c.totalCost / c.soldKg
  const breakEvenPricePerKg = sellable > 0 ? c.totalCost / (sellable * net) : 0

  // Kilos para cubrir los costos fijos: ganancia(k) = k·m − F, con m = ganancia por kilo comprado.
  const perKgBought = (1 - i.shrinkPct / 100) * (i.sellThroughPct / 100) * i.sellPricePerKg * net - i.originPricePerKg
  const breakEvenKg = perKgBought > 0 ? Math.ceil(c.tripCost / perKgBought) : null

  const suggestedPricePerKg = sellable > 0
    ? c.totalCost / (sellable * net * (1 - i.targetMarginPct / 100))
    : null

  const scenario = (label: string, change: Partial<TripInput>): TripScenario => {
    const s = tripCore({ ...i, ...change })
    return { label, profit: round2(s.profit), marginPct: s.revenue > 0 ? round2((s.profit / s.revenue) * 100) : null }
  }

  return {
    ok: true,
    soldKg: round2(c.soldKg),
    productCost: round2(c.productCost),
    tripCost: round2(c.tripCost),
    totalCost: round2(c.totalCost),
    landedPerKg: round2(landedPerKg),
    revenue: round2(c.revenue),
    profit: round2(c.profit),
    marginPct: c.revenue > 0 ? round2((c.profit / c.revenue) * 100) : null,
    breakEvenPricePerKg: round2(breakEvenPricePerKg),
    breakEvenKg,
    suggestedPricePerKg: suggestedPricePerKg === null ? null : round2(suggestedPricePerKg),
    scenarios: [
      scenario('Merma 5 puntos peor', { shrinkPct: Math.min(90, i.shrinkPct + 5) }),
      scenario('Precio de venta 10 % más bajo', { sellPricePerKg: i.sellPricePerKg * 0.9 }),
      scenario('Solo se vende el 80 %', { sellThroughPct: Math.min(i.sellThroughPct, 80) }),
    ],
  }
}

// ─── Cotización ───────────────────────────────────────────────────────────────

export interface QuoteLineInput {
  name: string
  qty: number
  /** Lo que te cuesta cada unidad puesta en tu local. */
  unitCost: number
}

export interface QuoteInput {
  lines: QuoteLineInput[]
  /** Margen sobre el precio de venta (no sobre el costo). */
  marginPct: number
  /** Descuento sobre el subtotal. */
  discountPct: number
  /** Envío que se le cobra al cliente (se asume que cubre su costo). */
  delivery: number
}

export interface QuoteLine {
  name: string
  qty: number
  unitCost: number
  unitPrice: number
  lineTotal: number
}

export interface QuoteOutput {
  lines: QuoteLine[]
  subtotal: number
  discount: number
  delivery: number
  total: number
  cost: number
  profit: number
  /** Ganancia sobre lo cobrado sin envío; null si no se cobra nada. */
  marginPct: number | null
}

export function computeQuote(i: QuoteInput): Result<QuoteOutput> {
  const lines = i.lines.filter(l => l.name.trim() || l.qty || l.unitCost)
  if (lines.length === 0) return { ok: false, error: 'Agrega al menos un artículo.' }
  if (lines.some(l => !l.name.trim() || !isNum(l.qty) || !isNum(l.unitCost) || l.qty <= 0 || l.unitCost < 0)) {
    return { ok: false, error: 'Cada artículo necesita nombre, cantidad y costo.' }
  }
  if (!isNum(i.marginPct) || i.marginPct < 0 || i.marginPct >= 90) return { ok: false, error: 'El margen debe estar entre 0 % y 90 %.' }
  if (!isNum(i.discountPct) || i.discountPct < 0 || i.discountPct > 50) return { ok: false, error: 'El descuento debe estar entre 0 % y 50 %.' }
  if (!isNum(i.delivery) || i.delivery < 0) return { ok: false, error: 'El envío no puede ser negativo.' }

  const priced: QuoteLine[] = lines.map((l) => {
    const unitPrice = round2(l.unitCost / (1 - i.marginPct / 100))
    return { name: l.name.trim(), qty: l.qty, unitCost: l.unitCost, unitPrice, lineTotal: round2(l.qty * unitPrice) }
  })
  const subtotal = round2(priced.reduce((n, l) => n + l.lineTotal, 0))
  const discount = round2(subtotal * (i.discountPct / 100))
  const cost = round2(lines.reduce((n, l) => n + l.qty * l.unitCost, 0))
  const sold = round2(subtotal - discount)
  const profit = round2(sold - cost)
  return {
    ok: true,
    lines: priced,
    subtotal,
    discount,
    delivery: round2(i.delivery),
    total: round2(sold + i.delivery),
    cost,
    profit,
    marginPct: sold > 0 ? round2((profit / sold) * 100) : null,
  }
}

/** Texto de la cotización listo para pegar en WhatsApp. */
export function quoteMessage(q: QuoteOutput, opts: { business?: string; validDays?: number; money: (n: number) => string }): string {
  const head = opts.business?.trim() ? `*Cotización — ${opts.business.trim()}*` : '*Cotización*'
  const rows = q.lines.map(l => `• ${l.name}: ${l.qty} × ${opts.money(l.unitPrice)} = ${opts.money(l.lineTotal)}`)
  const out = [head, '', ...rows, '']
  if (q.discount > 0) out.push(`Descuento: -${opts.money(q.discount)}`)
  if (q.delivery > 0) out.push(`Envío: ${opts.money(q.delivery)}`)
  out.push(`*Total: ${opts.money(q.total)}*`)
  if (opts.validDays && opts.validDays > 0) out.push(`Válida por ${opts.validDays} ${opts.validDays === 1 ? 'día' : 'días'}.`)
  return out.join('\n')
}

// ─── Reposición ───────────────────────────────────────────────────────────────

export interface RestockInput {
  name: string
  stock: number
  /** Unidades que se venden por día. */
  dailySales: number
  /** Días que tarda en llegar el pedido. */
  leadDays: number
  /** Para cuántos días quieres quedar surtido al llegar el pedido. */
  coverageDays: number
  /** Colchón extra por si se vende más de lo normal. */
  safetyPct: number
  /** Se compra por cajas/bultos de esta cantidad (1 = suelto). */
  packSize: number
  unitCost: number
}

export interface RestockOutput {
  name: string
  /** Días que alcanza el stock actual; null si no se vende. */
  daysLeft: number | null
  /** Con este stock o menos ya conviene pedir. */
  reorderPoint: number
  orderNow: boolean
  /** En cuántos días hay que hacer el pedido para no quedarte sin producto. */
  orderInDays: number | null
  orderQty: number
  orderCost: number
}

export function computeRestock(i: RestockInput): Result<RestockOutput> {
  if (![i.stock, i.dailySales, i.leadDays, i.coverageDays, i.safetyPct, i.packSize, i.unitCost].every(isNum)) {
    return { ok: false, error: 'Revisa los números: hay un campo vacío o inválido.' }
  }
  if (i.stock < 0 || i.dailySales < 0 || i.leadDays < 0 || i.unitCost < 0) return { ok: false, error: 'Los valores no pueden ser negativos.' }
  if (i.coverageDays <= 0) return { ok: false, error: 'Indica para cuántos días quieres quedar surtido.' }
  if (i.safetyPct < 0 || i.safetyPct > 200) return { ok: false, error: 'El colchón debe estar entre 0 % y 200 %.' }
  if (i.packSize < 1 || !Number.isInteger(i.packSize)) return { ok: false, error: 'La caja debe ser un número entero de 1 o más.' }

  const safety = 1 + i.safetyPct / 100
  const reorderPoint = Math.ceil(i.dailySales * i.leadDays * safety)
  const need = i.dailySales * (i.leadDays + i.coverageDays) * safety
  const raw = Math.max(0, need - i.stock)
  const orderQty = raw === 0 ? 0 : Math.ceil(raw / i.packSize) * i.packSize
  const daysLeft = i.dailySales > 0 ? round2(i.stock / i.dailySales) : null
  const orderInDays = daysLeft === null ? null : Math.max(0, Math.floor(daysLeft - i.leadDays))
  return {
    ok: true,
    name: i.name,
    daysLeft,
    reorderPoint,
    orderNow: i.dailySales > 0 && i.stock <= reorderPoint,
    orderInDays,
    orderQty,
    orderCost: round2(orderQty * i.unitCost),
  }
}

/** Texto del pedido al proveedor, listo para WhatsApp. */
export function restockCalcMessage(rows: RestockOutput[], opts: { supplier?: string; money: (n: number) => string }): string {
  const todo = rows.filter(r => r.orderQty > 0)
  if (todo.length === 0) return ''
  const total = round2(todo.reduce((n, r) => n + r.orderCost, 0))
  return [
    opts.supplier?.trim() ? `Hola ${opts.supplier.trim()}, quiero pedir:` : 'Hola, quiero pedir:',
    '',
    ...todo.map(r => `• ${r.name}: ${r.orderQty}`),
    '',
    `Total estimado: ${opts.money(total)}`,
  ].join('\n')
}
