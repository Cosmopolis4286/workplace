import { describe, it, expect } from 'vitest'
import { trustBadges, daysAgoLabel, catalogFreshnessLabel } from '../../utils/trust'

const NOW = new Date('2026-12-15T12:00:00Z')
const ago = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString()

describe('trustBadges', () => {
  it('sin datos no muestra nada', () => {
    expect(trustBadges(null)).toEqual([])
    expect(trustBadges({ phoneVerified: false, identityVerified: false, completedOperations: 1, hasHistory: false })).toEqual([])
  })
  it('muestra cada señal por separado, con lo que NO garantiza', () => {
    const b = trustBadges({ phoneVerified: true, identityVerified: false, completedOperations: 5, hasHistory: true })
    expect(b.map((x) => x.key)).toEqual(['phone', 'history'])
    expect(b[0].hint).toContain('No garantiza')
    expect(b[1].label).toBe('5 operaciones completadas')
  })
})

describe('daysAgoLabel / catalogFreshnessLabel', () => {
  it('describe la antigüedad en lenguaje cercano', () => {
    expect(daysAgoLabel(ago(0), NOW)).toBe('hoy')
    expect(daysAgoLabel(ago(1), NOW)).toBe('ayer')
    expect(daysAgoLabel(ago(5), NOW)).toBe('hace 5 días')
    expect(daysAgoLabel(ago(21), NOW)).toBe('hace 3 semanas')
    expect(daysAgoLabel(ago(90), NOW)).toBe('hace 3 meses')
    expect(daysAgoLabel(null, NOW)).toBe('')
  })
  it('si está desactualizado pide confirmar la disponibilidad', () => {
    expect(catalogFreshnessLabel(ago(2), false, NOW)).toEqual({ text: 'Catálogo actualizado hace 2 días', stale: false })
    expect(catalogFreshnessLabel(ago(20), true, NOW)?.text).toContain('confirma la disponibilidad')
    expect(catalogFreshnessLabel(null, false, NOW)).toBeNull()
  })
})
