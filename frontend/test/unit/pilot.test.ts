import { describe, expect, it } from 'vitest'
import { avgRequestsPerWeek, barHeight, goalState, goalText, parseTarget, pctText, requestsTrend, weekLabel } from '../../utils/pilot'

const w = (requests: number) => ({ weekStart: '2026-12-14', requests, measurable: 0, respondedIn24h: 0, respondedPct: null })

describe('pilot utils', () => {
  it('weekLabel formatea día y mes en español', () => {
    expect(weekLabel('2026-12-14')).toBe('14 dic')
    expect(weekLabel('2026-01-05')).toBe('5 ene')
    expect(weekLabel('basura')).toBe('basura')
  })
  it('pctText distingue 0% de sin datos', () => {
    expect(pctText(0)).toBe('0%')
    expect(pctText(null)).toBe('Sin datos')
    expect(pctText(75)).toBe('75%')
  })
  it('barHeight acota entre 0 y 100', () => {
    expect(barHeight(null)).toBe(0)
    expect(barHeight(150)).toBe(100)
    expect(barHeight(-5)).toBe(0)
    expect(barHeight(40)).toBe(40)
  })
  it('requestsTrend compara las dos últimas semanas', () => {
    expect(requestsTrend([w(10)])).toBeNull()
    expect(requestsTrend([w(0), w(5)])).toBeNull()
    expect(requestsTrend([w(10), w(15)])).toBe(50)
    expect(requestsTrend([w(10), w(5)])).toBe(-50)
  })
})

describe('metas del piloto', () => {
  it('goalState compara con la meta', () => {
    expect(goalState(50, undefined)).toBe('none')
    expect(goalState(null, 60)).toBe('nodata')
    expect(goalState(60, 60)).toBe('met')
    expect(goalState(59, 60)).toBe('below')
  })
  it('goalText describe el estado', () => {
    expect(goalText('none', undefined)).toBe('')
    expect(goalText('met', 60, '%')).toBe('Meta: 60% · lograda')
    expect(goalText('below', 60, '%')).toBe('Meta: 60% · por debajo')
    expect(goalText('nodata', 60, '%')).toBe('Meta: 60% · sin datos')
  })
  it('avgRequestsPerWeek redondea el promedio', () => {
    expect(avgRequestsPerWeek([])).toBe(0)
    expect(avgRequestsPerWeek([w(3), w(4)])).toBe(4)
  })
  it('parseTarget: vacío borra, inválido es undefined', () => {
    expect(parseTarget('  ', 100)).toBeNull()
    expect(parseTarget('70', 100)).toBe(70)
    expect(parseTarget('101', 100)).toBeUndefined()
    expect(parseTarget('-1', 100)).toBeUndefined()
    expect(parseTarget('abc', 100)).toBeUndefined()
  })
})
