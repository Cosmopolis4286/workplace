import { describe, it, expect } from 'vitest'
import { debtDueLabel } from '../../utils/ledger'

// 27-dic 15:00 UTC = 11:00 en Caracas (UTC-4).
const now = new Date('2026-12-27T15:00:00Z')
const base = { isOverdue: false, daysOverdue: 0 }

describe('debtDueLabel', () => {
  it('vencida con singular y plural', () => {
    expect(debtDueLabel({ dueDate: '2026-12-26T00:00:00Z', isOverdue: true, daysOverdue: 1 }, now)).toBe('Vencida hace 1 día')
    expect(debtDueLabel({ dueDate: '2026-12-20T00:00:00Z', isOverdue: true, daysOverdue: 7 }, now)).toBe('Vencida hace 7 días')
  })
  it('hoy, mañana y en N días (día de Caracas)', () => {
    expect(debtDueLabel({ ...base, dueDate: '2026-12-27T00:00:00Z' }, now)).toBe('Vence hoy')
    expect(debtDueLabel({ ...base, dueDate: '2026-12-28T00:00:00Z' }, now)).toBe('Vence mañana')
    expect(debtDueLabel({ ...base, dueDate: '2026-12-31T00:00:00Z' }, now)).toBe('Vence en 4 días')
  })
  it('sin fecha', () => {
    expect(debtDueLabel({ ...base, dueDate: null }, now)).toBe('Sin fecha de pago')
  })
})
