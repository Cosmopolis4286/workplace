import { describe, it, expect } from 'vitest'
import { REQUEST_FILTERS, filterCount, statusParam, nextStepHint } from '../../utils/serviceRequestFilters'

const ALL_STATUSES = [
  'PENDING', 'SEEN', 'CONTACTED', 'SCHEDULED', 'PREPARING', 'ON_THE_WAY', 'IN_PROGRESS',
  'PAUSED', 'AWAITING_DELIVERY', 'COMPLETION_PENDING', 'CLOSED', 'CANCELLED', 'REJECTED',
]

describe('serviceRequestFilters', () => {
  it('cada estado pertenece a exactamente un filtro (ninguno queda solo en «Todas»)', () => {
    for (const s of ALL_STATUSES) {
      const owners = REQUEST_FILTERS.filter((f) => f.statuses.includes(s))
      expect(owners, s).toHaveLength(1)
    }
  })

  it('los conteos de los filtros suman el total', () => {
    const counts: Record<string, number> = { PENDING: 2, IN_PROGRESS: 3, PAUSED: 1, CLOSED: 10 }
    const sum = REQUEST_FILTERS.filter((f) => f.value !== 'ALL').reduce((a, f) => a + filterCount(counts, f.value), 0)
    expect(sum).toBe(16)
    expect(filterCount(counts, 'ALL')).toBe(16)
    expect(filterCount(counts, 'ACTIVE')).toBe(4)
  })

  it('statusParam une los estados del grupo y deja vacío «Todas»', () => {
    expect(statusParam('ALL')).toBe('')
    expect(statusParam('ACTIVE')).toContain('IN_PROGRESS')
    expect(statusParam('nope')).toBe('')
  })

  it('da una pista para cada estado abierto, según el rol', () => {
    for (const s of ALL_STATUSES.slice(0, 10)) {
      expect(nextStepHint(s, 'provider')).not.toBe('')
      expect(nextStepHint(s, 'client')).not.toBe('')
    }
    expect(nextStepHint('CLOSED', 'client')).toBe('')
    expect(nextStepHint('CONTACTED', 'client', 'PENDING_FUNDS')).toMatch(/garantía/)
  })
})
