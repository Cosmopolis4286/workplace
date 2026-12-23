import { describe, expect, it } from 'vitest'
import {
  cutoffCountdown, depositOf, formatKg, hasColdAlert, kgToMin, linesTotal,
  minProgressPct, organizerActions, statusTone,
} from '../../utils/preorderLots'

describe('preorderLots utils', () => {
  it('progreso al mínimo: acotado entre 0 y 100', () => {
    expect(minProgressPct(0, 400)).toBe(0)
    expect(minProgressPct(100, 400)).toBe(25)
    expect(minProgressPct(400, 400)).toBe(100)
    expect(minProgressPct(900, 400)).toBe(100)
    expect(minProgressPct(10, 0)).toBe(0)
  })

  it('kilos que faltan: nunca negativo y sin ruido decimal', () => {
    expect(kgToMin(120.5, 400)).toBe(279.5)
    expect(kgToMin(400, 400)).toBe(0)
    expect(kgToMin(500, 400)).toBe(0)
    expect(kgToMin(0.1 + 0.2, 1)).toBe(0.7)
  })

  it('cuenta regresiva del corte', () => {
    const now = new Date('2026-12-23T00:00:00Z')
    expect(cutoffCountdown('2026-12-26T04:30:00Z', now)).toBe('3 d 4 h')
    expect(cutoffCountdown('2026-12-23T05:10:00Z', now)).toBe('5 h')
    expect(cutoffCountdown('2026-12-23T00:20:00Z', now)).toBe('20 min')
    expect(cutoffCountdown('2026-12-23T00:00:10Z', now)).toBe('1 min')
    expect(cutoffCountdown('2026-12-22T23:59:59Z', now)).toBe('Cerrado')
  })

  it('total y adelanto se redondean a centavos', () => {
    expect(linesTotal([{ kg: 20, unitPrice: 12.5 }, { kg: 1.5, unitPrice: 7.34 }])).toBe(261.01)
    expect(linesTotal([])).toBe(0)
    expect(depositOf(250, 30)).toBe(75)
    expect(depositOf(33.33, 50)).toBe(16.67)
    expect(depositOf(100, 0)).toBe(0)
  })

  it('formato de kilos y alerta de frío', () => {
    expect(formatKg(2)).toContain('2')
    expect(formatKg(2)).toContain('kg')
    expect(hasColdAlert([{ outOfRange: false }, { outOfRange: true }])).toBe(true)
    expect(hasColdAlert([{ outOfRange: false }])).toBe(false)
    expect(hasColdAlert([])).toBe(false)
  })

  it('acciones del organizador siguen el orden del lote', () => {
    expect(organizerActions('OPEN')).toEqual(['confirm', 'cancel'])
    expect(organizerActions('CONFIRMED')).toContain('depart')
    expect(organizerActions('CONFIRMED')).not.toContain('arrive')
    expect(organizerActions('IN_TRANSIT')).toContain('arrive')
    expect(organizerActions('ARRIVED')).toEqual(['reading', 'deliver'])
    expect(organizerActions('DELIVERED')).toEqual([])
    expect(organizerActions('CANCELLED')).toEqual([])
  })

  it('cada estado tiene un color', () => {
    expect(statusTone('OPEN')).toContain('blue')
    expect(statusTone('DELIVERED')).toContain('green')
    expect(statusTone('CANCELLED')).toContain('gray')
    expect(statusTone('ADJUSTED')).toContain('amber')
  })
})
