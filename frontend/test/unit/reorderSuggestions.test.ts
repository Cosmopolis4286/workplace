import { describe, it, expect } from 'vitest'
import { itemsLine, ageLabel } from '../../utils/reorder'

describe('itemsLine', () => {
  it('une los nombres con comas y «y»', () => {
    expect(itemsLine({ itemNames: ['Pan'], moreItems: 0 })).toBe('Pan')
    expect(itemsLine({ itemNames: ['Pan', 'Queso'], moreItems: 0 })).toBe('Pan y Queso')
    expect(itemsLine({ itemNames: ['Pan', 'Queso', 'Jugo'], moreItems: 0 })).toBe('Pan, Queso y Jugo')
  })
  it('cuenta el resto', () => {
    expect(itemsLine({ itemNames: ['Pan', 'Queso', 'Jugo'], moreItems: 2 })).toBe('Pan, Queso, Jugo y 2 más')
  })
  it('vacío si no hay nombres', () => {
    expect(itemsLine({ itemNames: [], moreItems: 0 })).toBe('')
  })
})

describe('ageLabel', () => {
  const now = new Date('2026-12-28T15:00:00')
  it('hoy, ayer y días', () => {
    expect(ageLabel('2026-12-28T08:00:00', now)).toBe('hoy')
    expect(ageLabel('2026-12-27T23:00:00', now)).toBe('ayer')
    expect(ageLabel('2026-12-20T10:00:00', now)).toBe('hace 8 días')
  })
  it('meses y fecha inválida', () => {
    expect(ageLabel('2026-10-01T10:00:00', now)).toBe('hace 2 meses')
    expect(ageLabel('basura', now)).toBe('')
  })
  it('una fecha futura no da negativos', () => {
    expect(ageLabel('2027-01-05T10:00:00', now)).toBe('hoy')
  })
})
