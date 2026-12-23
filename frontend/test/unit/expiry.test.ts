import { describe, expect, it } from 'vitest'
import { expiryLabel, expiryOf, lossReasonLabel, ymdFromIso } from '../../utils/expiry'
import { toProductPayload } from '../../utils/productPayload'

describe('expiry', () => {
  it('el día de Caracas, no el de UTC', () => {
    expect(ymdFromIso('2026-12-25T04:00:00.000Z')).toBe('2026-12-25')
    expect(ymdFromIso('2026-12-26T03:30:00.000Z')).toBe('2026-12-25')
    expect(ymdFromIso(null)).toBe('')
    expect(ymdFromIso('basura')).toBe('')
  })

  it('estado y días: último día vende, al siguiente vence', () => {
    const iso = '2026-12-25T04:00:00.000Z'
    expect(expiryOf(iso, new Date('2026-12-26T03:30:00Z'))).toEqual({ daysLeft: 0, state: 'SOON' })
    expect(expiryOf(iso, new Date('2026-12-26T04:10:00Z'))).toEqual({ daysLeft: -1, state: 'EXPIRED' })
    expect(expiryOf(iso, new Date('2026-12-20T16:00:00Z'))?.state).toBe('OK')
    expect(expiryOf(null)).toBeNull()
  })

  it('textos', () => {
    expect(expiryLabel(-1)).toBe('Venció ayer')
    expect(expiryLabel(-4)).toBe('Venció hace 4 días')
    expect(expiryLabel(0)).toBe('Vence hoy')
    expect(expiryLabel(1)).toBe('Vence mañana')
    expect(expiryLabel(3)).toBe('Vence en 3 días')
    expect(lossReasonLabel('EXPIRED')).toBe('Se venció')
    expect(lossReasonLabel('X')).toBe('X')
  })

  it('el payload del producto envía la fecha, la quita con vacío y no la toca si no existe', () => {
    const base = { name: 'Queso', price: 5, categoryId: 'c', compareAtPrice: null }
    expect(toProductPayload({ ...base, expiresAt: '2026-12-30' }).expiresAt).toBe('2026-12-30')
    expect(toProductPayload({ ...base, expiresAt: '' }).expiresAt).toBeNull()
    expect(toProductPayload(base)).not.toHaveProperty('expiresAt')
  })
})
