import { describe, expect, it } from 'vitest'
import { daysLeft, quoteLinesTotal, quoteShareText, quoteUrl } from '../../utils/quotes'

describe('quotes utils', () => {
  it('arma el enlace sin barras dobles', () => {
    expect(quoteUrl('https://app.example.com/', 'abc')).toBe('https://app.example.com/presupuesto/abc')
    expect(quoteUrl('http://localhost:3000', 'abc')).toBe('http://localhost:3000/presupuesto/abc')
  })

  it('total de líneas sin ruido de punto flotante', () => {
    expect(quoteLinesTotal([{ quantity: 3, unitPrice: 0.1 }])).toBe(0.3)
    expect(quoteLinesTotal([{ quantity: 1.5, unitPrice: 7.34 }, { quantity: 2, unitPrice: 1 }])).toBe(13.01)
    expect(quoteLinesTotal([])).toBe(0)
  })

  it('mensaje con nombre de pila, título, total, vigencia y enlace', () => {
    const t = quoteShareText({ title: 'Instalación eléctrica', clientName: 'Luis Pérez', total: 125.5, validUntil: '2026-12-30T12:00:00Z', url: 'https://x/presupuesto/t', from: 'Electro Ana' })
    expect(t).toContain('Hola Luis')
    expect(t).toContain('de Electro Ana')
    expect(t).toContain('«Instalación eléctrica» por $125,50')
    expect(t).toContain('https://x/presupuesto/t')
    expect(quoteShareText({ title: 't', total: 1, validUntil: '2026-12-30T12:00:00Z', url: 'u' })).toMatch(/^Hola, te envío/)
  })

  it('días que quedan; vencido es null', () => {
    const now = new Date('2026-12-23T12:00:00Z').getTime()
    expect(daysLeft('2026-12-26T12:00:00Z', now)).toBe(3)
    expect(daysLeft('2026-12-23T18:00:00Z', now)).toBe(0)
    expect(daysLeft('2026-12-22T12:00:00Z', now)).toBeNull()
  })
})
