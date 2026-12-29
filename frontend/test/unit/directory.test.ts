import { describe, it, expect } from 'vitest'
import { PLACE_CATEGORIES, PLACE_REPORT_REASONS, caracasInputToIso, categoryLabel, isoToCaracasInput, onDutyLabel, reportReasonLabel, telHref, verifiedLabel, whatsappHref } from '../../utils/directory'

describe('telHref', () => {
  it('deja solo dígitos y +', () => {
    expect(telHref('0287-123 45(67)')).toBe('tel:02871234567')
    expect(telHref('+58 412 1234567')).toBe('tel:+584121234567')
  })
})

describe('whatsappHref', () => {
  it.each([
    ['0412-123 4567', 'https://wa.me/584121234567'],
    ['+58 412 1234567', 'https://wa.me/584121234567'],
    ['4121234567', 'https://wa.me/584121234567'],
    ['00584121234567', 'https://wa.me/584121234567'],
  ])('%s → %s', (raw, url) => {
    expect(whatsappHref(raw)).toBe(url)
  })
  it('un fijo o un número raro no tiene WhatsApp', () => {
    expect(whatsappHref('0287-1234567')).toBeNull()
    expect(whatsappHref('123')).toBeNull()
  })
})

describe('categorías y turno', () => {
  it('cada categoría tiene etiqueta con emoji', () => {
    for (const c of PLACE_CATEGORIES) expect(categoryLabel(c.value)).toContain(c.label)
  })
  it('turno con y sin fecha, en hora de Caracas', () => {
    expect(onDutyLabel(null)).toBe('De turno')
    // 28-dic 12:00 UTC = 8:00 en Caracas
    expect(onDutyLabel('2026-12-28T12:00:00Z')).toMatch(/^De turno hasta el 28\/12/)
    expect(onDutyLabel('2026-12-28T12:00:00Z')).toMatch(/8:00/)
  })
})

describe('hora de Caracas en el formulario', () => {
  it('ida y vuelta entre datetime-local y ISO UTC', () => {
    expect(caracasInputToIso('2026-12-28T08:00')).toBe('2026-12-28T12:00:00.000Z')
    expect(isoToCaracasInput('2026-12-28T12:00:00.000Z')).toBe('2026-12-28T08:00')
    expect(isoToCaracasInput(caracasInputToIso('2026-12-31T22:30'))).toBe('2026-12-31T22:30')
  })
  it('vacío o inválido es null / cadena vacía', () => {
    expect(caracasInputToIso('')).toBeNull()
    expect(caracasInputToIso('basura')).toBeNull()
    expect(isoToCaracasInput(null)).toBe('')
  })
})

describe('verifiedLabel y motivos de aviso', () => {
  const now = new Date('2026-12-29T12:00:00Z').getTime()
  const ago = (d: number) => new Date(now - d * 86400000).toISOString()

  it('dice hace cuánto se verificó, en la unidad que se entiende', () => {
    expect(verifiedLabel(null, now)).toBe('Sin verificar')
    expect(verifiedLabel(ago(0), now)).toBe('Verificado hoy')
    expect(verifiedLabel(ago(1), now)).toBe('Verificado hace 1 día')
    expect(verifiedLabel(ago(4), now)).toBe('Verificado hace 4 días')
    expect(verifiedLabel(ago(7), now)).toBe('Verificado hace 1 semana')
    expect(verifiedLabel(ago(21), now)).toBe('Verificado hace 3 semanas')
    expect(verifiedLabel(ago(95), now)).toBe('Verificado hace 3 meses')
  })

  it('cada motivo tiene su texto', () => {
    expect(reportReasonLabel('CLOSED')).toBe('Ya cerró o no existe')
    expect(PLACE_REPORT_REASONS.map((r) => r.value)).toEqual(['WRONG_PHONE', 'CLOSED', 'WRONG_ADDRESS', 'WRONG_HOURS', 'OTHER'])
  })
})
