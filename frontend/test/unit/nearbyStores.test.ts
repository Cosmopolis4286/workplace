import { describe, it, expect } from 'vitest'
import { distanceLabel } from '../../utils/nearbyStores'

describe('distanceLabel', () => {
  it('muestra metros por debajo del kilómetro', () => {
    expect(distanceLabel(300)).toBe('a 300 m')
    expect(distanceLabel(900)).toBe('a 900 m')
  })

  it('muestra kilómetros con coma decimal y sin decimales desde 10 km', () => {
    expect(distanceLabel(1200)).toBe('a 1,2 km')
    expect(distanceLabel(1000)).toBe('a 1,0 km')
    expect(distanceLabel(12_400)).toBe('a 12 km')
  })

  it('no inventa una distancia por debajo de 100 m', () => {
    expect(distanceLabel(0)).toBe('a menos de 100 m')
  })

  it('devuelve vacío si no hay dato o es inválido', () => {
    expect(distanceLabel(null)).toBe('')
    expect(distanceLabel(undefined)).toBe('')
    expect(distanceLabel(-5)).toBe('')
    expect(distanceLabel(Number.NaN)).toBe('')
  })
})
