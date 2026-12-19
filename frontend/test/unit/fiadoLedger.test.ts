import { describe, it, expect } from 'vitest'
import { sortForCollection, reminderAgeLabel, wasRemindedRecently } from '../../utils/fiadoLedger'

const NOW = new Date('2026-12-19T12:00:00Z').getTime()

describe('sortForCollection', () => {
  it('pone primero a los vencidos, con el mayor atraso arriba, y luego por saldo', () => {
    const rows = [
      { id: 'a', balanceUsd: 100, maxDaysOverdue: 0 },
      { id: 'b', balanceUsd: 5, maxDaysOverdue: 3 },
      { id: 'c', balanceUsd: 20, maxDaysOverdue: 10 },
      { id: 'd', balanceUsd: 150, maxDaysOverdue: 0 },
    ]
    expect(sortForCollection(rows).map(r => r.id)).toEqual(['c', 'b', 'd', 'a'])
  })

  it('no muta la entrada y tolera filas sin atraso', () => {
    const rows = [{ balanceUsd: 1 }, { balanceUsd: 2 }]
    expect(sortForCollection(rows).map(r => r.balanceUsd)).toEqual([2, 1])
    expect(rows.map(r => r.balanceUsd)).toEqual([1, 2])
  })
})

describe('reminderAgeLabel', () => {
  it('describe cuándo fue el último recordatorio', () => {
    expect(reminderAgeLabel(null, NOW)).toBeNull()
    expect(reminderAgeLabel('2026-12-19T08:00:00Z', NOW)).toBe('Recordado hoy')
    expect(reminderAgeLabel('2026-12-18T08:00:00Z', NOW)).toBe('Recordado ayer')
    expect(reminderAgeLabel('2026-12-14T08:00:00Z', NOW)).toBe('Recordado hace 5 días')
  })
})

describe('wasRemindedRecently', () => {
  it('detecta recordatorios de las últimas 48 h', () => {
    expect(wasRemindedRecently(null, 2, NOW)).toBe(false)
    expect(wasRemindedRecently('2026-12-18T12:00:00Z', 2, NOW)).toBe(true)
    expect(wasRemindedRecently('2026-12-10T12:00:00Z', 2, NOW)).toBe(false)
  })
})
