import { describe, expect, it } from 'vitest'
import { buildSecurityChecklist, pendingFirst } from '../../utils/securityChecklist'
import { attentionEvents, describeSecurityEvent, relativeTime, type SecurityEvent } from '../../utils/securityEvents'

describe('buildSecurityChecklist', () => {
  it('con todo hecho: nivel alto y 100 %', () => {
    const c = buildSecurityChecklist({ emailVerified: true, phoneVerified: true, twoFactorEnabled: true })
    expect(c).toMatchObject({ done: 3, total: 3, percent: 100, level: 'high', headline: 'Tu cuenta está bien protegida' })
  })
  it('con dos de tres: nivel medio', () => {
    const c = buildSecurityChecklist({ emailVerified: true, phoneVerified: true })
    expect(c).toMatchObject({ done: 2, percent: 67, level: 'medium' })
  })
  it('con uno o ninguno: nivel bajo; un campo ausente cuenta como no hecho', () => {
    expect(buildSecurityChecklist({ emailVerified: true }).level).toBe('low')
    const none = buildSecurityChecklist({})
    expect(none).toMatchObject({ done: 0, percent: 0, level: 'low' })
    expect(none.items.every((i) => !i.done)).toBe(true)
  })
  it('cada pendiente dice dónde se arregla', () => {
    const c = buildSecurityChecklist({})
    expect(c.items.find((i) => i.id === 'twoFactor')?.to).toBe('/settings?activar=2fa')
    expect(c.items.find((i) => i.id === 'phone')?.to).toBe('#phone-verification')
    expect(c.items.find((i) => i.id === 'email')?.to).toBe('#email-verification')
  })
  it('pendingFirst pone lo pendiente primero y 2FA como lo más importante', () => {
    const c = buildSecurityChecklist({ emailVerified: true })
    expect(pendingFirst(c.items).map((i) => i.id)).toEqual(['twoFactor', 'phone', 'email'])
  })
})

const NOW = Date.parse('2026-12-23T12:00:00Z')
const ev = (type: string, minutesAgo: number, extra: Partial<SecurityEvent> = {}): SecurityEvent => ({
  type,
  timestamp: new Date(NOW - minutesAgo * 60_000).toISOString(),
  ...extra,
})

describe('describeSecurityEvent', () => {
  it('traduce los tipos que el backend registra de verdad', () => {
    expect(describeSecurityEvent(ev('REVOKED_REFRESH_TOKEN_REUSE', 1)).tone).toBe('danger')
    expect(describeSecurityEvent(ev('REFRESH_IP_MISMATCH', 1)).tone).toBe('warning')
    expect(describeSecurityEvent(ev('REFRESH_DEVICE_MISMATCH', 1)).tone).toBe('warning')
    expect(describeSecurityEvent(ev('SUSPICIOUS_USER_AGENT', 1)).tone).toBe('warning')
    expect(describeSecurityEvent(ev('REFRESH_TOKEN_REUSE_OR_RACE', 1)).tone).toBe('info')
    expect(describeSecurityEvent(ev('LOGOUT', 1)).title).toBe('Cerraste sesión')
  })
  it('no depende del severity del backend, que falta en varios tipos (llega como LOW)', () => {
    expect(describeSecurityEvent(ev('REVOKED_REFRESH_TOKEN_REUSE', 1, { severity: 'LOW' })).tone).toBe('danger')
  })
  it('un tipo desconocido cae al severity y nunca rompe', () => {
    expect(describeSecurityEvent(ev('ALGO_NUEVO', 1, { severity: 'HIGH' })).tone).toBe('danger')
    expect(describeSecurityEvent(ev('ALGO_NUEVO', 1, { severity: 'MEDIUM' })).tone).toBe('warning')
    expect(describeSecurityEvent(ev('ALGO_NUEVO', 1)).tone).toBe('info')
    expect(describeSecurityEvent(ev('ALGO_NUEVO', 1)).title).toBe('Actividad de seguridad')
  })
})

describe('attentionEvents', () => {
  it('deja solo lo que pide atención y es reciente', () => {
    const events = [
      ev('LOGOUT', 5),
      ev('REFRESH_IP_MISMATCH', 60),
      ev('REVOKED_REFRESH_TOKEN_REUSE', 60 * 24 * 40), // hace 40 días
      ev('SUSPICIOUS_USER_AGENT', 60 * 24 * 3),
      { type: 'X', timestamp: 'no es fecha' },
    ]
    expect(attentionEvents(events, NOW).map((e) => e.type)).toEqual(['REFRESH_IP_MISMATCH', 'SUSPICIOUS_USER_AGENT'])
  })
})

describe('relativeTime', () => {
  it('escala de minutos a días', () => {
    const t = (m: number) => relativeTime(new Date(NOW - m * 60_000).toISOString(), NOW)
    expect(t(0)).toBe('justo ahora')
    expect(t(5)).toBe('hace 5 min')
    expect(t(60)).toBe('hace 1 hora')
    expect(t(180)).toBe('hace 3 horas')
    expect(t(60 * 24)).toBe('hace 1 día')
    expect(t(60 * 24 * 5)).toBe('hace 5 días')
  })
  it('una fecha inválida no rompe', () => {
    expect(relativeTime('nada', NOW)).toBe('')
  })
})
