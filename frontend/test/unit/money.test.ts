import { describe, it, expect } from 'vitest'
import { formatMoney, convertMoney, moneyParts } from '../../utils/money'

// 1 USD = 245,5 Bs
const rateOf = (code: string) => (code === 'VES' ? 245.5 : null)
const noRates = () => null

describe('formatMoney', () => {
  it('dólares con $ y bolívares como "Bs" (no "Bs.S")', () => {
    expect(formatMoney(1234.5, 'USD')).toBe('$1.234,50')
    expect(formatMoney(34894.23, 'VES')).toBe('Bs 34.894,23')
    expect(formatMoney(5, 'COP', 'COP$')).toBe('COP$ 5,00')
    expect(formatMoney(5, 'EUR')).toBe('EUR 5,00')
  })

  it('un valor que no es número se ve como raya', () => {
    expect(formatMoney(NaN, 'USD')).toBe('—')
  })
})

describe('convertMoney', () => {
  it('USD a bolívares con la tasa del día', () => {
    expect(convertMoney(142.14, 'USD', 'VES', rateOf)).toBeCloseTo(34895.37, 1)
  })

  it('bolívares a USD', () => {
    expect(convertMoney(245.5, 'VES', 'USD', rateOf)).toBeCloseTo(1, 5)
  })

  it('la misma moneda no necesita tasa', () => {
    expect(convertMoney(10, 'USD', 'USD', noRates)).toBe(10)
    expect(convertMoney(10, 'VES', 'VES', noRates)).toBe(10)
  })

  it('sin tasa no se inventa la conversión', () => {
    expect(convertMoney(10, 'USD', 'VES', noRates)).toBeNull()
    expect(convertMoney(10, 'VES', 'USD', noRates)).toBeNull()
  })

  it('una tasa en cero o negativa no sirve', () => {
    expect(convertMoney(10, 'USD', 'VES', () => 0)).toBeNull()
    expect(convertMoney(10, 'USD', 'VES', () => -3)).toBeNull()
  })
})

describe('moneyParts: el caso del restaurante que vende en USD', () => {
  it('viendo en USD: principal en $ y equivalente en Bs', () => {
    const p = moneyParts(142.14, 'USD', 'USD', rateOf)
    expect(p.primary).toBe('$142,14')
    expect(p.secondary).toMatch(/^≈ Bs 34\.89\d,\d{2}$/)
  })

  it('viendo en Bs: convierte (antes mostraba "Bs.S 142,14") y el equivalente es en USD', () => {
    const p = moneyParts(142.14, 'USD', 'VES', rateOf)
    expect(p.primary).toMatch(/^Bs 34\.89\d,\d{2}$/)
    expect(p.primary).not.toBe('Bs 142,14')
    expect(p.secondary).toBe('≈ $142,14')
  })

  it('sin tasa: el importe se queda en SU moneda, nunca con la etiqueta equivocada', () => {
    const p = moneyParts(142.14, 'USD', 'VES', noRates)
    expect(p.primary).toBe('$142,14')
    expect(p.secondary).toBeNull()
  })

  it('un comercio que vende en bolívares: los datos están en VES', () => {
    const p = moneyParts(24550, 'VES', 'VES', rateOf)
    expect(p.primary).toBe('Bs 24.550,00')
    expect(p.secondary).toBe('≈ $100,00')
  })

  it('sin dato (carga o sin información): raya, sin equivalente', () => {
    expect(moneyParts(null, 'USD', 'USD', rateOf)).toEqual({ primary: '—', secondary: null })
    expect(moneyParts(undefined, 'USD', 'USD', rateOf)).toEqual({ primary: '—', secondary: null })
  })
})
