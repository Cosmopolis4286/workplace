import { describe, expect, it } from 'vitest'
import { availableStock, formatQty, formatStock, isWholeUnit, stockLevel } from '../../utils/stockQty'

describe('stockQty', () => {
  it('disponible = stock − parte vendida, nunca negativo', () => {
    expect(availableStock({ stock: 3, stockFraction: 0.5 })).toBe(2.5)
    expect(availableStock({ stock: 3, stockFraction: '0.250' })).toBe(2.75)
    expect(availableStock({ stock: 3 })).toBe(3)
    expect(availableStock({ stock: 3, stockFraction: null })).toBe(3)
    expect(availableStock({ stock: 0, stockFraction: 0.5 })).toBe(0)
    expect(availableStock({ stock: 1, stockFraction: 'abc' })).toBe(1)
  })

  it('sin ruido de punto flotante', () => {
    expect(availableStock({ stock: 1, stockFraction: 0.9 })).toBe(0.1)
    expect(availableStock({ stock: 13, stockFraction: 0.333 })).toBe(12.667)
  })

  it('formatea con coma y muestra la unidad solo si no es «unidad»', () => {
    expect(formatQty(12.5)).toBe('12,5')
    expect(formatQty(3)).toBe('3')
    expect(formatStock({ stock: 13, stockFraction: 0.5, unit: 'kg' })).toBe('12,5 kg')
    expect(formatStock({ stock: 3, unit: 'unidad' })).toBe('3')
    expect(formatStock({ stock: 3 })).toBe('3')
    expect(formatStock({ stock: 2, stockFraction: 0.5, unit: 'L' })).toBe('1,5 L')
  })

  it('unidades enteras', () => {
    expect(isWholeUnit('unidad')).toBe(true)
    expect(isWholeUnit(' Unidades ')).toBe(true)
    expect(isWholeUnit(undefined)).toBe(true)
    expect(isWholeUnit('kg')).toBe(false)
    expect(isWholeUnit('paquete')).toBe(true)
    expect(isWholeUnit(' Litros ')).toBe(false)
  })

  it('nivel: agotado, bajo o bien según lo disponible', () => {
    expect(stockLevel({ stock: 0, minStock: 2 })).toBe('out')
    expect(stockLevel({ stock: 0, stockFraction: 0.5, minStock: 2 })).toBe('out')
    expect(stockLevel({ stock: 1, stockFraction: 0.9, minStock: 2 })).toBe('low') // quedan 0,1
    expect(stockLevel({ stock: 2, stockFraction: 0.5, minStock: 2 })).toBe('low') // 1,5 ≤ 2
    expect(stockLevel({ stock: 3, stockFraction: 0.5, minStock: 2 })).toBe('ok') // 2,5 > 2
  })
})
