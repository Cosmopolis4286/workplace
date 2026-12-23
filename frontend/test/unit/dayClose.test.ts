import { describe, expect, it } from 'vitest'
import { dateLabel, dayCloseText, shiftDay, type DayClose } from '../../utils/dayClose'

const base: DayClose = {
  date: '2026-12-23',
  sales: {
    count: 9, usd: 75.5, ves: 1500,
    byMethodUsd: [{ method: 'CASH', total: 50, count: 5 }, { method: 'TRANSFER', total: 25.5, count: 1 }],
    byMethodVes: [{ method: 'PAGO_MOVIL', total: 1200, count: 2 }],
  },
  purchases: 20, expenses: 8.25, netUsd: 47.25,
  losses: { costUsd: 6, count: 2 },
  cash: [{ closedAt: '2026-12-23T22:00:00Z', difference: -1.5, differenceVes: 0 }],
}

describe('dayClose', () => {
  it('fecha legible y cambio de día cruzando mes y año', () => {
    expect(dateLabel('2026-12-23')).toBe('23 de diciembre de 2026')
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28')
    expect(shiftDay('raro', 1)).toBe('raro')
  })

  it('el texto trae ventas por medio, gastos, mermas y caja', () => {
    const t = dayCloseText(base, 'Bodega Ana')
    expect(t).toContain('Cierre del 23 de diciembre de 2026 — Bodega Ana')
    expect(t).toContain('Ventas: $75,50 + Bs 1.500,00 (9 ventas)')
    expect(t).toContain('· Efectivo: $50,00')
    expect(t).toContain('· Pago móvil en Bs: Bs 1.200,00')
    expect(t).toContain('Compras: $20,00')
    expect(t).toContain('Mermas: $6,00 (2)')
    expect(t).toContain('Queda del día en $: $47,25')
    expect(t).toContain('Caja: $: faltan $1,50 · Bs: cuadró')
    expect(t).toContain('no incluye lo cobrado en Bs')
  })

  it('un día sin ventas ni caja lo dice y no inventa líneas', () => {
    const t = dayCloseText({ ...base, sales: { count: 0, usd: 0, ves: 0, byMethodUsd: [], byMethodVes: [] }, purchases: 0, expenses: 0, losses: { costUsd: 0, count: 0 }, netUsd: 0, cash: [] })
    expect(t).toContain('sin ventas registradas')
    expect(t).not.toContain('Compras')
    expect(t).not.toContain('Caja')
  })

  it('un día en pérdida muestra el signo', () => {
    expect(dayCloseText({ ...base, netUsd: -12.5 })).toContain('Queda del día en $: -$12,50')
  })
})
