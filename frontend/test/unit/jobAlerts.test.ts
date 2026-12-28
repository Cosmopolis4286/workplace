import { describe, it, expect } from 'vitest'
import { jobAlertText, hasJobAlert } from '../../utils/jobAlerts'

describe('jobAlertText', () => {
  it('limpia espacios y pasa a minúsculas', () => {
    expect(jobAlertText('  Cajero   PANADERÍA ')).toBe('cajero panadería')
  })
  it('rechaza textos de menos de 3 o más de 80 caracteres', () => {
    expect(jobAlertText('ab')).toBeNull()
    expect(jobAlertText('   ')).toBeNull()
    expect(jobAlertText('a'.repeat(81))).toBeNull()
    expect(jobAlertText('a'.repeat(80))).toHaveLength(80)
  })
})

describe('hasJobAlert', () => {
  it('detecta una alerta ya guardada sin importar mayúsculas', () => {
    const alerts = [{ query: 'cajero' }, { query: 'chef en caracas' }]
    expect(hasJobAlert(alerts, 'Cajero')).toBe(true)
    expect(hasJobAlert(alerts, 'mesero')).toBe(false)
    expect(hasJobAlert([], 'cajero')).toBe(false)
  })
})

import { alertCreatedLabel } from '../../utils/jobAlerts'

describe('alertCreatedLabel', () => {
  const now = new Date('2026-12-28T12:00:00Z')
  it('dice hoy, ayer o hace N días', () => {
    expect(alertCreatedLabel('2026-12-28T08:00:00Z', now)).toBe('hoy')
    expect(alertCreatedLabel('2026-12-27T08:00:00Z', now)).toBe('ayer')
    expect(alertCreatedLabel('2026-12-20T08:00:00Z', now)).toBe('hace 8 días')
    expect(alertCreatedLabel('basura', now)).toBe('hoy')
  })
})
