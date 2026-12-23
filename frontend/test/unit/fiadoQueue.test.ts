import { describe, expect, it } from 'vitest'
import { collectionQueue } from '../../utils/fiadoLedger'

const NOW = new Date('2026-12-23T12:00:00Z').getTime()
const row = (id: string, over: Partial<{ balanceUsd: number; maxDaysOverdue: number; lastRemindedAt: string | null; noCustomer: boolean }> = {}) => ({
  customer: over.noCustomer ? null : { id, phone: '04141234567' },
  balanceUsd: over.balanceUsd ?? 10,
  maxDaysOverdue: over.maxDaysOverdue ?? 5,
  lastRemindedAt: over.lastRemindedAt ?? null,
})

describe('collectionQueue', () => {
  it('solo vencidos con cliente, el atraso más largo primero', () => {
    const q = collectionQueue([
      row('a', { maxDaysOverdue: 3 }),
      row('b', { maxDaysOverdue: 0 }), // no vencido
      row('c', { maxDaysOverdue: 12 }),
      row('d', { noCustomer: true }),
    ], NOW)
    expect(q.map(r => r.customer?.id)).toEqual(['c', 'a'])
  })

  it('no insiste con quien se le recordó hace poco', () => {
    const q = collectionQueue([
      row('a', { lastRemindedAt: '2026-12-23T08:00:00Z' }), // hoy
      row('b', { lastRemindedAt: '2026-12-20T08:00:00Z' }), // hace 3 días: de nuevo
      row('c'),
    ], NOW)
    expect(q.map(r => r.customer?.id).sort()).toEqual(['b', 'c'])
  })

  it('ignora saldos en cero y no muta la entrada', () => {
    const rows = [row('a', { balanceUsd: 0 }), row('b')]
    const copy = [...rows]
    expect(collectionQueue(rows, NOW).map(r => r.customer?.id)).toEqual(['b'])
    expect(rows).toEqual(copy)
  })
})
