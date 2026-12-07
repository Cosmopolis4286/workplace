import { describe, it, expect } from 'vitest'
import { waitingLabel, waitingSeverity } from '../../composables/dashboard/useAdminQueue'

const NOW = new Date('2026-12-10T12:00:00Z').getTime()
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString()

describe('cola de pendientes del admin', () => {
  it('describe cuánto lleva esperando', () => {
    expect(waitingLabel(null, NOW)).toBe('')
    expect(waitingLabel(ago(0.2), NOW)).toBe('desde hoy')
    expect(waitingLabel(ago(1), NOW)).toBe('desde ayer')
    expect(waitingLabel(ago(5), NOW)).toBe('hace 5 días')
  })

  it('marca retraso a los 3 días y vencido a los 7', () => {
    expect(waitingSeverity(null, NOW)).toBe('ok')
    expect(waitingSeverity(ago(2), NOW)).toBe('ok')
    expect(waitingSeverity(ago(3), NOW)).toBe('late')
    expect(waitingSeverity(ago(7), NOW)).toBe('overdue')
  })
})
