import { describe, expect, it } from 'vitest'
import { vesDifference, vesDifferenceLabel, formatBs } from '../../utils/cashVes'

describe('cashVes', () => {
  it('diferencia contado − esperado, sin ruido de centavos', () => {
    expect(vesDifference(3400, 3500)).toBe(-100)
    expect(vesDifference('3500.10', '3500.00')).toBe(0.1)
    expect(vesDifference(0.3, 0.1 + 0.1)).toBe(0.1)
  })

  it('sin contar no hay diferencia', () => {
    expect(vesDifference(null, 100)).toBeNull()
    expect(vesDifference(undefined, 100)).toBeNull()
    expect(vesDifference('', 100)).toBeNull()
  })

  it('etiquetas', () => {
    expect(vesDifferenceLabel(null)).toBe('')
    expect(vesDifferenceLabel(0)).toMatch(/cuadran/)
    expect(vesDifferenceLabel(-100)).toMatch(/^Faltante de Bs/)
    expect(vesDifferenceLabel(25)).toMatch(/^Sobrante de Bs/)
    expect(formatBs(1234.5)).toBe('Bs 1.234,50')
  })
})
