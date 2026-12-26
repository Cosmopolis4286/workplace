import { describe, expect, it } from 'vitest'
import { differenceLabel, settlementDifference } from '~/composables/delivery/useDriverSettlements'

describe('rendición del repartidor (frontend)', () => {
  it('la diferencia se calcula en céntimos exactos (sin 0.30000000000000004)', () => {
    expect(settlementDifference(0.3, 0.1 + 0.2)).toBe(0)
    expect(settlementDifference(12, 15)).toBe(-3)
    expect(settlementDifference(15.55, 15)).toBe(0.55)
  })

  it('el texto dice si falta o sobra', () => {
    expect(differenceLabel(0)).toBe('Sin diferencias')
    expect(differenceLabel(-3)).toBe('Faltan $3.00')
    expect(differenceLabel(0.55)).toBe('Sobran $0.55')
  })
})
