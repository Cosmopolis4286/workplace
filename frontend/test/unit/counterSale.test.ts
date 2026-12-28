import { describe, expect, it } from 'vitest'
import { formatSaleMoney, newClientId, parseDecimal, paymentLabel, pendingSales, rejectedSales, saleTotal } from '../../utils/counterSale'

describe('counterSale utils', () => {
  it('saleTotal no arrastra errores de punto flotante', () => {
    expect(saleTotal([{ name: 'a', quantity: 3, unitPrice: 0.1 }])).toBe(0.3)
    expect(saleTotal([{ name: 'queso', quantity: 0.75, unitPrice: 8 }])).toBe(6)
    expect(saleTotal([])).toBe(0)
  })

  it('parseDecimal acepta coma y rechaza basura', () => {
    expect(parseDecimal('1,5')).toBe(1.5)
    expect(parseDecimal(' 2.25 ')).toBe(2.25)
    expect(parseDecimal('')).toBeNull()
    expect(parseDecimal('abc')).toBeNull()
    expect(parseDecimal('-3')).toBeNull()
    expect(parseDecimal(null)).toBeNull()
  })

  it('formatSaleMoney distingue dólares y bolívares', () => {
    expect(formatSaleMoney(5, 'USD').startsWith('$')).toBe(true)
    expect(formatSaleMoney(5, 'VES').startsWith('Bs ')).toBe(true)
  })

  it('paymentLabel traduce y deja pasar valores desconocidos', () => {
    expect(paymentLabel('PAGO_MOVIL')).toBe('Pago Móvil')
    expect(paymentLabel('RARO')).toBe('RARO')
  })

  it('newClientId genera UUID v4 distintos', () => {
    const a = newClientId()
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(newClientId()).not.toBe(a)
  })

  it('pendingSales lee solo las ventas del usuario en la cola', () => {
    const base = { createdAt: '2026-12-19T10:00:00Z', label: 'Venta' }
    const outbox = [
      {
        ...base, id: '1', userId: 'u1', method: 'POST' as const, url: '/counter-sales',
        body: { clientId: 'c1', currency: 'VES', paymentMethod: 'ZELLE', items: [{ name: 'x', quantity: 2, unitPrice: 1.5 }] },
      },
      { ...base, id: '2', userId: 'u2', method: 'POST' as const, url: '/counter-sales', body: { clientId: 'c2', items: [] } },
      { ...base, id: '3', userId: 'u1', method: 'PATCH' as const, url: '/catalog/orders/o/delivered', body: {} },
    ]
    expect(pendingSales(outbox, 'u1')).toEqual([
      { clientId: 'c1', soldAt: '2026-12-19T10:00:00Z', total: 3, currency: 'VES', paymentMethod: 'ZELLE', lines: 1 },
    ])
    expect(pendingSales(outbox, undefined)).toEqual([])
  })

  it('rejectedSales conserva el motivo y filtra por usuario y ruta', () => {
    const base = { createdAt: '2026-12-19T10:00:00Z', label: 'Venta', rejectedAt: '2026-12-19T11:00:00Z' }
    const items = [
      { ...base, id: 'r1', userId: 'u1', method: 'POST' as const, url: '/counter-sales', reason: 'Más de 30 días', body: { clientId: 'c1', items: [{ name: 'x', quantity: 1, unitPrice: 2 }] } },
      { ...base, id: 'r2', userId: 'u2', method: 'POST' as const, url: '/counter-sales', reason: 'x', body: {} },
      { ...base, id: 'r3', userId: 'u1', method: 'PATCH' as const, url: '/otra', reason: 'x', body: {} },
    ]
    const out = rejectedSales(items, 'u1')
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ id: 'r1', reason: 'Más de 30 días', total: 2, clientId: 'c1' })
    expect(rejectedSales(items, undefined)).toEqual([])
  })
})
