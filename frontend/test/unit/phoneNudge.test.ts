import { describe, it, expect } from 'vitest'
import { shouldShowPhoneNudge } from '../../utils/phoneNudge'

const NOW = new Date('2026-12-19T12:00:00Z').getTime()
const daysAgo = (d: number) => NOW - d * 86400000

describe('aviso de teléfono sin verificar', () => {
  it('no aparece si la verificación no está habilitada o ya está hecha', () => {
    expect(shouldShowPhoneNudge({ available: false, verified: false, dismissedAt: null, now: NOW })).toBe(false)
    expect(shouldShowPhoneNudge({ available: true, verified: true, dismissedAt: null, now: NOW })).toBe(false)
  })

  it('aparece si se puede verificar y nunca se descartó', () => {
    expect(shouldShowPhoneNudge({ available: true, verified: false, dismissedAt: null, now: NOW })).toBe(true)
  })

  it('descartado: vuelve a los 7 días', () => {
    expect(shouldShowPhoneNudge({ available: true, verified: false, dismissedAt: daysAgo(2), now: NOW })).toBe(false)
    expect(shouldShowPhoneNudge({ available: true, verified: false, dismissedAt: daysAgo(7), now: NOW })).toBe(true)
  })
})
