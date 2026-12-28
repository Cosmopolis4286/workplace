import { describe, it, expect } from 'vitest'
import { activityState, alertHint, linkDaysLeft, linkExpiryLabel, isStrongPassword, isValidConsentCode, linkStatusInfo, linkSummary, linkSummaryText, parsePrice, sortLinksByAttention } from '../../utils/promoter'

const NOW = new Date('2026-12-15T12:00:00Z').getTime()
const inDays = (d: number) => new Date(NOW + d * 24 * 60 * 60 * 1000).toISOString()

describe('promoter utils', () => {
  it('cuenta los días que le quedan a la autorización', () => {
    expect(linkDaysLeft(inDays(90), NOW)).toBe(90)
    expect(linkDaysLeft(inDays(-3), NOW)).toBe(0)
    expect(linkDaysLeft(null, NOW)).toBeNull()
  })

  it('describe el vencimiento en palabras', () => {
    expect(linkExpiryLabel(inDays(0.2), NOW)).toBe('vence mañana')
    expect(linkExpiryLabel(inDays(-1), NOW)).toBe('vence hoy')
    expect(linkExpiryLabel(inDays(30), NOW)).toBe('vence en 30 días')
    expect(linkExpiryLabel(undefined, NOW)).toBe('')
  })

  it('el estado pendiente avisa que no se puede cambiar nada', () => {
    expect(linkStatusInfo('PENDING').hint).toMatch(/no puedes cambiar nada/)
    expect(linkStatusInfo('ACTIVE').label).toBe('Autorizado')
    expect(linkStatusInfo('EXPIRED').label).toBe('Autorización vencida')
    expect(linkStatusInfo('REVOKED').label).toBe('Sin acceso')
  })

  it('valida el código de 6 dígitos', () => {
    expect(isValidConsentCode('123456')).toBe(true)
    expect(isValidConsentCode(' 123456 ')).toBe(true)
    expect(isValidConsentCode('12345')).toBe(false)
    expect(isValidConsentCode('12a456')).toBe(false)
  })

  it('normaliza el precio', () => {
    expect(parsePrice('2,5')).toBe(2.5)
    expect(parsePrice(3.456)).toBe(3.46)
    expect(parsePrice('')).toBeNull()
    expect(parsePrice('0')).toBe(0)
    expect(parsePrice('abc')).toBeNull()
    expect(parsePrice(-1)).toBeNull()
  })

  it('valida la contraseña como el registro', () => {
    expect(isStrongPassword('Clave1234')).toBe(true)
    expect(isStrongPassword('clave1234')).toBe(false)
    expect(isStrongPassword('Clave12')).toBe(false)
    expect(isStrongPassword('ClaveClave')).toBe(false)
  })

  it('un cambio deshecho no se puede deshacer otra vez', () => {
    expect(activityState({ reverted: true, revertible: true })).toBe('reverted')
    expect(activityState({ reverted: false, revertible: true })).toBe('revertible')
    expect(activityState({ reverted: false, revertible: false })).toBe('fixed')
  })

  it('cada alerta explica qué mirar y las desconocidas tienen texto por defecto', () => {
    expect(alertHint('EXTREME_PRICE_CHANGE')).toMatch(/error de digitación/)
    expect(alertHint('HIGH_VOLUME')).toMatch(/carga masiva/)
    expect(alertHint('NIGHT_ACTIVITY')).toMatch(/Venezuela/)
    expect(alertHint('OTRA')).toMatch(/Uso inusual/)
  })
})

describe('prioridad de negocios del promotor', () => {
  const now = NOW
  const rows = [
    { id: 'ok', status: 'ACTIVE' as const, expiresAt: inDays(60) },
    { id: 'soon', status: 'ACTIVE' as const, expiresAt: inDays(5) },
    { id: 'pend', status: 'PENDING' as const, expiresAt: null },
    { id: 'exp', status: 'EXPIRED' as const, expiresAt: inDays(-3) },
    { id: 'rev', status: 'REVOKED' as const, expiresAt: null },
    { id: 'soon2', status: 'ACTIVE' as const, expiresAt: inDays(2) },
  ]

  it('ordena: vencidos, pendientes, por vencer (el más cercano primero), al día, sin acceso', () => {
    expect(sortLinksByAttention(rows, now).map((r) => r.id)).toEqual(['exp', 'pend', 'soon2', 'soon', 'ok', 'rev'])
  })

  it('cuenta y redacta el resumen', () => {
    const s = linkSummary(rows, now)
    expect(s).toEqual({ pending: 1, expiringSoon: 2, expired: 1 })
    expect(linkSummaryText(s)).toBe('1 esperando el código del dueño · 2 por vencer · 1 vencidos')
    expect(linkSummaryText({ pending: 0, expiringSoon: 0, expired: 0 })).toBe('')
  })
})
