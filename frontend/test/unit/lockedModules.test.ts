import { describe, expect, it } from 'vitest'
import { lockHelpText, lockReasonText, requestState, sortLocked } from '../../utils/lockedModules'

const NOW = new Date('2026-12-14T12:00:00Z')

describe('lockReasonText / lockHelpText', () => {
  it('explica si falta por plan o por rubro', () => {
    expect(lockReasonText('PLAN')).toMatch(/plan/)
    expect(lockReasonText('RUBRO')).toMatch(/rubro/)
    expect(lockHelpText('PLAN')).toMatch(/cambiar de plan/)
    expect(lockHelpText('RUBRO')).toMatch(/administrador/)
  })
})

describe('requestState', () => {
  it('sin solicitud', () => {
    expect(requestState(null, NOW)).toEqual({ kind: 'none' })
    expect(requestState('no es fecha', NOW)).toEqual({ kind: 'none' })
  })
  it('esperando durante el plazo', () => {
    expect(requestState('2026-12-12T12:00:00Z', NOW).kind).toBe('waiting')
  })
  it('pasado el plazo se puede insistir', () => {
    expect(requestState('2026-12-01T12:00:00Z', NOW).kind).toBe('retry')
  })
})

describe('sortLocked', () => {
  const labels = { services: 'Servicios', jobs: 'Empleos', wallets: 'Billeteras' }
  const list = [
    { module: 'wallets', reason: 'PLAN' as const, requestedAt: null },
    { module: 'services', reason: 'RUBRO' as const, requestedAt: null },
    { module: 'jobs', reason: 'PLAN' as const, requestedAt: null },
  ]
  it('ordena por nombre', () => {
    expect(sortLocked(list, null, labels).map((m) => m.module)).toEqual(['wallets', 'jobs', 'services'])
  })
  it('pone primero el módulo buscado', () => {
    expect(sortLocked(list, 'services', labels)[0].module).toBe('services')
  })
  it('no modifica la lista original', () => {
    const copy = [...list]
    sortLocked(list, 'services', labels)
    expect(list).toEqual(copy)
  })
})
