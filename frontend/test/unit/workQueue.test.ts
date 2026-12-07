import { describe, it, expect } from 'vitest'
import { waitingLabel, waitingSeverity, itemSeverity, type WorkQueueItem } from '../../composables/dashboard/useWorkQueue'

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
  const item = (over: Partial<WorkQueueItem>): WorkQueueItem => ({
    key: 'k', label: 'L', hint: 'h', count: 1, oldestAt: null, to: '/x', ...over,
  })

  it('la severidad del backend manda sobre la calculada por días', () => {
    expect(itemSeverity(item({ oldestAt: ago(30), severity: 'normal' }), NOW)).toBe('ok')
    expect(itemSeverity(item({ oldestAt: ago(0), severity: 'overdue' }), NOW)).toBe('overdue')
  })

  it('sin severidad del backend se calcula por antigüedad; sin pendientes siempre ok', () => {
    expect(itemSeverity(item({ oldestAt: ago(8) }), NOW)).toBe('overdue')
    expect(itemSeverity(item({ count: 0, oldestAt: ago(30), severity: 'overdue' }), NOW)).toBe('ok')
  })
})
