import { describe, it, expect } from 'vitest'
import {
  emptyWeek, formatTime12, getOpenStatus, parseBusinessHours, validateWeek, weeklySummary,
  type BusinessHours,
} from '../../utils/businessHours'

// Caracas = UTC-4 todo el año.
const caracas = (iso: string) => new Date(`${iso}-04:00`)

function hours(partial: Partial<BusinessHours['days']>): BusinessHours {
  return { timezone: 'America/Caracas', days: { ...emptyWeek(), ...partial } }
}

describe('formatTime12', () => {
  it('convierte a 12 horas', () => {
    expect(formatTime12('00:00')).toBe('12:00 am')
    expect(formatTime12('09:05')).toBe('9:05 am')
    expect(formatTime12('12:00')).toBe('12:00 pm')
    expect(formatTime12('20:30')).toBe('8:30 pm')
  })
})

describe('getOpenStatus', () => {
  const h = hours({
    mon: [{ open: '09:00', close: '13:00' }, { open: '15:00', close: '20:00' }],
    fri: [{ open: '18:00', close: '02:00' }],
  })

  it('sin horario no hay estado', () => {
    expect(getOpenStatus(null)).toBeNull()
  })

  it('abierto dentro de una franja', () => {
    // 2026-12-07 es lunes
    expect(getOpenStatus(h, caracas('2026-12-07T10:00:00'))).toEqual({ open: true, label: 'Abierto · cierra 1:00 pm' })
  })

  it('cerrado en el descanso: abre hoy', () => {
    expect(getOpenStatus(h, caracas('2026-12-07T14:00:00'))?.label).toBe('Cerrado · abre hoy 3:00 pm')
  })

  it('cerrado tras el cierre: próximo día con horario', () => {
    expect(getOpenStatus(h, caracas('2026-12-07T21:00:00'))?.label).toBe('Cerrado · abre el viernes 6:00 pm')
  })

  it('mañana cuando el siguiente día abre', () => {
    const d = hours({ tue: [{ open: '08:00', close: '12:00' }] })
    expect(getOpenStatus(d, caracas('2026-12-07T21:00:00'))?.label).toBe('Cerrado · abre mañana 8:00 am')
  })

  it('franja nocturna: abierta al día siguiente antes del cierre', () => {
    // viernes 11 dic 23:00 y sábado 12 dic 01:00
    expect(getOpenStatus(h, caracas('2026-12-11T23:00:00'))?.open).toBe(true)
    expect(getOpenStatus(h, caracas('2026-12-12T01:00:00'))).toEqual({ open: true, label: 'Abierto · cierra 2:00 am' })
    expect(getOpenStatus(h, caracas('2026-12-12T03:00:00'))?.open).toBe(false)
  })

  it('usa la zona del comercio, no la del navegador', () => {
    const bog = { ...h, timezone: 'America/Bogota' } // UTC-5
    // 10:30 Caracas = 09:30 Bogotá → abierto; 09:30 Caracas = 08:30 Bogotá → cerrado
    expect(getOpenStatus(bog, caracas('2026-12-07T10:30:00'))?.open).toBe(true)
    expect(getOpenStatus(bog, caracas('2026-12-07T09:30:00'))?.open).toBe(false)
  })
})

describe('parseBusinessHours', () => {
  it('descarta formas inválidas', () => {
    expect(parseBusinessHours(null)).toBeNull()
    expect(parseBusinessHours({ days: {} })).toBeNull()
    expect(parseBusinessHours({ days: { mon: [{ open: 'x', close: '10:00' }] } })).toBeNull()
  })
  it('lee un horario válido con zona por defecto', () => {
    const r = parseBusinessHours({ days: { mon: [{ open: '09:00', close: '10:00' }] } })
    expect(r?.timezone).toBe('America/Caracas')
    expect(r?.days.mon).toHaveLength(1)
  })
})

describe('weeklySummary', () => {
  it('agrupa días consecutivos iguales', () => {
    const r = [{ open: '09:00', close: '18:00' }]
    const rows = weeklySummary(hours({ mon: r, tue: r, wed: r, thu: r, fri: r }))
    expect(rows).toEqual([
      { days: 'Lunes a Viernes', text: '9:00 am – 6:00 pm' },
      { days: 'Sábado a Domingo', text: 'Cerrado' },
    ])
  })
})

describe('validateWeek', () => {
  it('acepta semana válida y detecta solapes o franjas vacías', () => {
    expect(validateWeek(hours({ mon: [{ open: '09:00', close: '12:00' }] }).days)).toBeNull()
    expect(validateWeek(hours({ mon: [{ open: '09:00', close: '12:00' }, { open: '11:00', close: '14:00' }] }).days)).toMatch(/solapan/)
    expect(validateWeek(hours({ tue: [{ open: '', close: '12:00' }] }).days)).toMatch(/completa/)
    expect(validateWeek(hours({ tue: [{ open: '10:00', close: '10:00' }] }).days)).toMatch(/iguales/)
  })
})
