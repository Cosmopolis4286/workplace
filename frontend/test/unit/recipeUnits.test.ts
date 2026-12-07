import { describe, it, expect } from 'vitest'
import { baseKind, unitOptions, toBase, formatBase } from '../../utils/recipeUnits'

describe('recipeUnits', () => {
  it('reconoce unidades base de peso y volumen', () => {
    expect(baseKind('g')).toBe('g')
    expect(baseKind(' Gramos ')).toBe('g')
    expect(baseKind('ml')).toBe('ml')
    expect(baseKind('unidad')).toBe('unit')
  })

  it('ofrece kg/L solo cuando la base es g/ml', () => {
    expect(unitOptions('g').map(o => o.value)).toEqual(['g', 'kg'])
    expect(unitOptions('ml').map(o => o.value)).toEqual(['ml', 'l'])
    expect(unitOptions('lata').map(o => o.label)).toEqual(['lata'])
  })

  it('convierte decimales a entero base, y rechaza lo no exacto', () => {
    expect(toBase(0.25, 1000)).toBe(250)
    expect(toBase(1.5, 1000)).toBe(1500)
    expect(toBase(200, 1)).toBe(200)
    expect(toBase(0.0005, 1000)).toBeNull()
    expect(toBase(2.5, 1)).toBeNull()
    expect(toBase(0, 1)).toBeNull()
  })

  it('formatea la base de forma legible', () => {
    expect(formatBase(250, 'g')).toBe('250 g')
    expect(formatBase(1500, 'g')).toBe('1,5 kg')
    expect(formatBase(2000, 'ml')).toBe('2 L')
    expect(formatBase(3, 'unidad')).toBe('3 unidad')
  })
})
