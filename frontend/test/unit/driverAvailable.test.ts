import { describe, it, expect } from 'vitest'
import { claimErrorMessage, deliveryWaitingLabel } from '../../utils/driverAvailable'

const now = new Date('2026-12-28T15:00:00Z')
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString()

describe('deliveryWaitingLabel', () => {
  it('recién, minutos, horas y días', () => {
    expect(deliveryWaitingLabel(ago(30_000), now)).toBe('recién')
    expect(deliveryWaitingLabel(ago(12 * 60_000), now)).toBe('hace 12 min')
    expect(deliveryWaitingLabel(ago(2 * 3_600_000), now)).toBe('hace 2 h')
    expect(deliveryWaitingLabel(ago(24 * 3_600_000), now)).toBe('hace 1 día')
    expect(deliveryWaitingLabel(ago(3 * 24 * 3_600_000), now)).toBe('hace 3 días')
  })
  it('una fecha futura no da negativos', () => {
    expect(deliveryWaitingLabel(new Date(now.getTime() + 60_000).toISOString(), now)).toBe('recién')
  })
})

describe('claimErrorMessage', () => {
  it('usa el mensaje del servidor o uno genérico', () => {
    expect(claimErrorMessage({ data: { message: 'Otro repartidor ya tomó esta entrega' } })).toBe('Otro repartidor ya tomó esta entrega')
    expect(claimErrorMessage({})).toMatch(/No se pudo tomar la entrega/)
  })
})
