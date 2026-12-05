import { describe, it, expect } from 'vitest'
import { profileCompleteness } from '../../utils/profileCompleteness'

describe('profileCompleteness', () => {
  it('cuenta recién creada: 0% y todos los pasos pendientes', () => {
    const r = profileCompleteness({ role: 'NORMAL' })
    expect(r.percent).toBe(0)
    expect(r.complete).toBe(false)
    expect(r.pending.map((s) => s.key).sort()).toEqual(['avatar', 'email', 'identity', 'location', 'phone'])
  })

  it('el nombre de usuario solo se pide a quien vende (PROFESIONAL)', () => {
    expect(profileCompleteness({ role: 'NORMAL' }).steps.some((s) => s.key === 'username')).toBe(false)
    expect(profileCompleteness({ role: 'PROFESIONAL' }).steps.some((s) => s.key === 'username')).toBe(true)
  })

  it('perfil completo: 100% y sin pendientes', () => {
    const r = profileCompleteness({
      role: 'PROFESIONAL', avatar: '/uploads/a.png', phone: '0414-1234567', emailVerified: true,
      state: 'Miranda', city: 'Chacao', username: 'maria', kycStatus: 'APPROVED',
    })
    expect(r.percent).toBe(100)
    expect(r.complete).toBe(true)
    expect(r.pending).toEqual([])
  })

  it('ubicación pide estado Y ciudad; los espacios en blanco no cuentan', () => {
    expect(profileCompleteness({ state: 'Lara' }).steps.find((s) => s.key === 'location')!.done).toBe(false)
    expect(profileCompleteness({ state: 'Lara', city: 'Barquisimeto' }).steps.find((s) => s.key === 'location')!.done).toBe(true)
    expect(profileCompleteness({ phone: '   ' }).steps.find((s) => s.key === 'phone')!.done).toBe(false)
  })

  it('identidad: aprobada y en revisión están hechas; rechazada pide reenviar', () => {
    const step = (kycStatus: any) => profileCompleteness({ kycStatus }).steps.find((s) => s.key === 'identity')!
    expect(step('APPROVED').done).toBe(true)
    expect(step('PENDING').done).toBe(true)
    expect(step('NONE').done).toBe(false)
    expect(step('REJECTED').done).toBe(false)
    expect(step('REJECTED').actionLabel).toBe('Reenviar')
    expect(step('REJECTED').action).toEqual({ type: 'link', to: '/verification' })
  })

  it('cada paso trae su acción siguiente', () => {
    const r = profileCompleteness({})
    expect(r.steps.find((s) => s.key === 'avatar')!.action).toEqual({ type: 'avatar' })
    expect(r.steps.find((s) => s.key === 'email')!.action).toEqual({ type: 'section', section: 'seguridad' })
  })
})
