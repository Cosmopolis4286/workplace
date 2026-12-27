import { describe, it, expect } from 'vitest'
import { loyaltyPercent, loyaltyProgressText } from '../../utils/loyalty'

describe('loyaltyProgressText', () => {
  it('muestra el avance y lo que falta', () => {
    expect(loyaltyProgressText({ stamps: 4, required: 10, remaining: 6, canRedeem: false })).toBe('4 de 10 sellos · te faltan 6')
  })
  it('singular cuando falta uno', () => {
    expect(loyaltyProgressText({ stamps: 9, required: 10, remaining: 1, canRedeem: false })).toBe('9 de 10 sellos · te falta 1')
  })
  it('tarjeta completa', () => {
    expect(loyaltyProgressText({ stamps: 10, required: 10, remaining: 0, canRedeem: true })).toBe('¡Tarjeta completa! (10 de 10)')
  })
})

describe('loyaltyPercent', () => {
  it('redondea y acota entre 0 y 100', () => {
    expect(loyaltyPercent({ stamps: 1, required: 3 })).toBe(33)
    expect(loyaltyPercent({ stamps: 15, required: 10 })).toBe(100)
    expect(loyaltyPercent({ stamps: -1, required: 10 })).toBe(0)
    expect(loyaltyPercent({ stamps: 3, required: 0 })).toBe(0)
  })
})
