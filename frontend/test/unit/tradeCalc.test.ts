import { describe, expect, it } from 'vitest'
import {
  computeQuote, computeRestock, computeTrip, parseNum, quoteMessage, restockCalcMessage,
  type TripInput,
} from '../../utils/tradeCalc'

const trip = (over: Partial<TripInput> = {}): TripInput => ({
  purchaseKg: 400, originPricePerKg: 5, shrinkPct: 5,
  freight: 200, ice: 60, fuelTolls: 30, labor: 10, other: 0,
  sellPricePerKg: 8, sellThroughPct: 100, commissionPct: 0, targetMarginPct: 20,
  ...over,
})
const money = (n: number) => `$${n.toFixed(2)}`

describe('parseNum', () => {
  it('acepta coma, rechaza texto', () => {
    expect(parseNum('1,5')).toBe(1.5)
    expect(parseNum(' 3 ')).toBe(3)
    expect(parseNum('')).toBeNull()
    expect(parseNum('abc')).toBeNull()
    expect(parseNum(null)).toBeNull()
  })
})

describe('computeTrip', () => {
  it('calcula costo puesto, ganancia y punto de equilibrio', () => {
    const r = computeTrip(trip())
    if (!r.ok) throw new Error(r.error)
    expect(r.soldKg).toBe(380)
    expect(r.productCost).toBe(2000)
    expect(r.tripCost).toBe(300)
    expect(r.totalCost).toBe(2300)
    expect(r.landedPerKg).toBe(6.05) // 2300 / 380
    expect(r.revenue).toBe(3040)
    expect(r.profit).toBe(740)
    expect(r.marginPct).toBe(24.34)
    expect(r.breakEvenPricePerKg).toBe(6.05)
  })

  it('kilos mínimos del lote: con ese volumen no se pierde', () => {
    const r = computeTrip(trip())
    if (!r.ok) throw new Error(r.error)
    // ganancia por kilo comprado = 0,95·8 − 5 = 2,6 → 300 / 2,6 = 115,4 → 116
    expect(r.breakEvenKg).toBe(116)
    const at = computeTrip(trip({ purchaseKg: r.breakEvenKg! }))
    if (!at.ok) throw new Error(at.error)
    expect(at.profit).toBeGreaterThanOrEqual(0)
    const below = computeTrip(trip({ purchaseKg: r.breakEvenKg! - 1 }))
    if (!below.ok) throw new Error(below.error)
    expect(below.profit).toBeLessThan(0)
  })

  it('si el precio no cubre ni el producto, no hay kilos que alcancen', () => {
    const r = computeTrip(trip({ sellPricePerKg: 4 }))
    if (!r.ok) throw new Error(r.error)
    expect(r.breakEvenKg).toBeNull()
    expect(r.profit).toBeLessThan(0)
  })

  it('precio sugerido logra el margen buscado', () => {
    const r = computeTrip(trip())
    if (!r.ok) throw new Error(r.error)
    const again = computeTrip(trip({ sellPricePerKg: r.suggestedPricePerKg! }))
    if (!again.ok) throw new Error(again.error)
    expect(again.marginPct).toBeGreaterThanOrEqual(19.9)
    expect(again.marginPct).toBeLessThanOrEqual(20.1)
  })

  it('vender menos del lote baja la ganancia y la comisión también', () => {
    const base = computeTrip(trip())
    const less = computeTrip(trip({ sellThroughPct: 70 }))
    const fee = computeTrip(trip({ commissionPct: 5 }))
    if (!base.ok || !less.ok || !fee.ok) throw new Error('inválido')
    expect(less.profit).toBeLessThan(base.profit)
    expect(fee.revenue).toBe(2888)
  })

  it('los escenarios de riesgo empeoran la ganancia', () => {
    const r = computeTrip(trip())
    if (!r.ok) throw new Error(r.error)
    expect(r.scenarios).toHaveLength(3)
    for (const s of r.scenarios) expect(s.profit).toBeLessThan(r.profit)
  })

  it('rechaza datos inválidos con un mensaje', () => {
    expect(computeTrip(trip({ purchaseKg: 0 }))).toMatchObject({ ok: false })
    expect(computeTrip(trip({ shrinkPct: 95 }))).toMatchObject({ ok: false })
    expect(computeTrip(trip({ freight: -1 }))).toMatchObject({ ok: false })
    expect(computeTrip(trip({ sellThroughPct: 0 }))).toMatchObject({ ok: false })
    expect(computeTrip(trip({ originPricePerKg: Number.NaN }))).toMatchObject({ ok: false })
  })
})

describe('computeQuote', () => {
  const lines = [
    { name: 'Cemento', qty: 10, unitCost: 8 },
    { name: 'Cabilla', qty: 4, unitCost: 12.5 },
  ]
  it('el margen es sobre el precio de venta', () => {
    const r = computeQuote({ lines, marginPct: 20, discountPct: 0, delivery: 0 })
    if (!r.ok) throw new Error(r.error)
    expect(r.lines[0]).toMatchObject({ unitPrice: 10, lineTotal: 100 })
    expect(r.lines[1]).toMatchObject({ unitPrice: 15.63, lineTotal: 62.52 })
    expect(r.cost).toBe(130)
    expect(r.total).toBe(162.52)
    expect(r.marginPct).toBeGreaterThan(19.9)
  })

  it('el descuento baja la ganancia; el envío no cuenta como ganancia', () => {
    const r = computeQuote({ lines, marginPct: 20, discountPct: 10, delivery: 5 })
    if (!r.ok) throw new Error(r.error)
    expect(r.discount).toBe(16.25)
    expect(r.total).toBe(151.27) // 162.52 − 16.25 + 5
    expect(r.profit).toBe(16.27)
  })

  it('valida artículos, margen y descuento', () => {
    expect(computeQuote({ lines: [], marginPct: 20, discountPct: 0, delivery: 0 })).toMatchObject({ ok: false })
    expect(computeQuote({ lines: [{ name: '', qty: 1, unitCost: 1 }], marginPct: 20, discountPct: 0, delivery: 0 })).toMatchObject({ ok: false })
    expect(computeQuote({ lines, marginPct: 95, discountPct: 0, delivery: 0 })).toMatchObject({ ok: false })
    expect(computeQuote({ lines, marginPct: 20, discountPct: 60, delivery: 0 })).toMatchObject({ ok: false })
  })

  it('arma el mensaje para WhatsApp', () => {
    const r = computeQuote({ lines, marginPct: 20, discountPct: 0, delivery: 5 })
    if (!r.ok) throw new Error(r.error)
    const text = quoteMessage(r, { business: 'Ferretería Luz', validDays: 3, money })
    expect(text).toContain('*Cotización — Ferretería Luz*')
    expect(text).toContain('• Cemento: 10 × $10.00 = $100.00')
    expect(text).toContain('Envío: $5.00')
    expect(text).toContain('*Total: $167.52*')
    expect(text).toContain('Válida por 3 días.')
  })
})

describe('computeRestock', () => {
  const base = { name: 'Harina', stock: 20, dailySales: 10, leadDays: 2, coverageDays: 7, safetyPct: 20, packSize: 1, unitCost: 1.5 }
  it('calcula cuánto pedir y cuándo', () => {
    const r = computeRestock(base)
    if (!r.ok) throw new Error(r.error)
    // necesidad = 10·(2+7)·1,2 = 108 → 108 − 20 = 88
    expect(r.orderQty).toBe(88)
    expect(r.orderCost).toBe(132)
    expect(r.reorderPoint).toBe(24) // 10·2·1,2
    expect(r.orderNow).toBe(true)
    expect(r.daysLeft).toBe(2)
    expect(r.orderInDays).toBe(0)
  })

  it('redondea hacia arriba a cajas completas', () => {
    const r = computeRestock({ ...base, packSize: 12 })
    if (!r.ok) throw new Error(r.error)
    expect(r.orderQty).toBe(96) // 88 → 8 cajas de 12
    expect(r.orderQty % 12).toBe(0)
  })

  it('con stock de sobra no pide nada y avisa en cuántos días', () => {
    const r = computeRestock({ ...base, stock: 500 })
    if (!r.ok) throw new Error(r.error)
    expect(r.orderQty).toBe(0)
    expect(r.orderNow).toBe(false)
    expect(r.orderInDays).toBe(48) // 50 días de stock − 2 de entrega
  })

  it('un producto que no se vende no genera pedido', () => {
    const r = computeRestock({ ...base, dailySales: 0 })
    if (!r.ok) throw new Error(r.error)
    expect(r.orderQty).toBe(0)
    expect(r.daysLeft).toBeNull()
    expect(r.orderNow).toBe(false)
  })

  it('valida entradas', () => {
    expect(computeRestock({ ...base, coverageDays: 0 })).toMatchObject({ ok: false })
    expect(computeRestock({ ...base, packSize: 0 })).toMatchObject({ ok: false })
    expect(computeRestock({ ...base, stock: -1 })).toMatchObject({ ok: false })
    expect(computeRestock({ ...base, leadDays: Number.NaN })).toMatchObject({ ok: false })
  })

  it('arma el pedido para el proveedor solo con lo que hay que pedir', () => {
    const a = computeRestock(base)
    const b = computeRestock({ ...base, name: 'Arroz', stock: 500 })
    if (!a.ok || !b.ok) throw new Error('inválido')
    const text = restockCalcMessage([a, b], { supplier: 'Don Luis', money })
    expect(text).toContain('Hola Don Luis')
    expect(text).toContain('• Harina: 88')
    expect(text).not.toContain('Arroz')
    expect(text).toContain('Total estimado: $132.00')
    expect(restockCalcMessage([b], { money })).toBe('')
  })
})
