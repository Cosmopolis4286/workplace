import { describe, expect, it } from 'vitest'
import { monthLabel, shiftMonth, statementText, type IncomeStatement } from '../../utils/incomeStatement'

const base: IncomeStatement = {
  month: '2026-12',
  isFreelancer: false,
  income: { orders: 100, counterSalesUsd: 50, counterSalesVes: 3650, counterSalesVesInUsd: 100, vesConverted: true, services: 0, total: 250 },
  purchases: 60,
  expenses: { total: 50.5, byCategory: [{ name: 'Alquiler', total: 40 }, { name: 'Luz', total: 10.5 }] },
  net: 139.5,
  marginPct: 55.8,
  vesPerUsd: 36.5,
}

describe('incomeStatement', () => {
  it('nombre del mes en español', () => {
    expect(monthLabel('2026-12')).toBe('diciembre 2026')
    expect(monthLabel('2026-01')).toBe('enero 2026')
    expect(monthLabel('raro')).toBe('raro')
  })

  it('cambia de mes cruzando el año', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2026-06', -3)).toBe('2026-03')
    expect(shiftMonth('raro', 1)).toBe('raro')
  })

  it('el texto incluye ingresos, gastos, lo que queda y la aclaración', () => {
    const t = statementText(base, 'Bodega Ana')
    expect(t).toContain('diciembre 2026 — Bodega Ana')
    expect(t).toContain('Ingresos: $250,00')
    expect(t).toContain('Compras de mercancía: $60,00')
    expect(t).toContain('· Alquiler: $40,00')
    expect(t).toContain('Queda: $139,50 (55,8 % de los ingresos)')
    expect(t).toContain('no un documento oficial')
  })

  it('sin tasa avisa que los Bs no suman', () => {
    const t = statementText({ ...base, income: { ...base.income, vesConverted: false } })
    expect(t).toContain('sin sumar al total: no hay tasa')
  })

  it('un mes en pérdida muestra el signo y un independiente solo sus ingresos', () => {
    expect(statementText({ ...base, net: -12.5, marginPct: null })).toContain('Queda: -$12,50')
    const t = statementText({ ...base, isFreelancer: true, income: { ...base.income, orders: 0, counterSalesUsd: 0, counterSalesVes: 0, services: 80, total: 80 } })
    expect(t).toContain('Servicios: $80,00')
    expect(t).not.toContain('Gastos:')
  })
})
