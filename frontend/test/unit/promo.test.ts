import { describe, it, expect } from 'vitest'
import { discountPercent, normalizeCompareAtPrice, previousPrice } from '../../utils/promo'

describe('promo', () => {
  it('hay oferta solo si el precio anterior es mayor', () => {
    expect(previousPrice(10, 15)).toBe(15)
    expect(previousPrice(10, 10)).toBeNull()
    expect(previousPrice(10, 8)).toBeNull()
    expect(previousPrice(10, null)).toBeNull()
    expect(previousPrice('10.00', '15.00')).toBe(15) // Prisma serializa los Decimal como texto
  })

  it('calcula el porcentaje redondeado, con mínimo 1', () => {
    expect(discountPercent(8, 10)).toBe(20)
    expect(discountPercent('5.00', '6.00')).toBe(17)
    expect(discountPercent(9.99, 10)).toBe(1)
    expect(discountPercent(10, 10)).toBeNull()
    expect(discountPercent(10, undefined)).toBeNull()
  })

  it('normaliza el campo del formulario', () => {
    expect(normalizeCompareAtPrice('')).toBeNull()
    expect(normalizeCompareAtPrice(0)).toBeNull()
    expect(normalizeCompareAtPrice(null)).toBeNull()
    expect(normalizeCompareAtPrice('12.5')).toBe(12.5)
    expect(normalizeCompareAtPrice(15)).toBe(15)
  })
})
