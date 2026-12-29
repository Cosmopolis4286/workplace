import { describe, it, expect } from 'vitest'
import { hasZoneAlert, zoneAlertText } from '../../utils/zoneAlerts'

describe('zoneAlertText', () => {
  it('limpia, pasa a minúsculas y exige 3 a 80 caracteres', () => {
    expect(zoneAlertText('  Bombona   GAS ')).toBe('bombona gas')
    expect(zoneAlertText('ab')).toBeNull()
    expect(zoneAlertText('a'.repeat(81))).toBeNull()
  })
})

describe('hasZoneAlert', () => {
  const alerts = [{ query: 'bombona gas', municipality: 'Casacoima' }]
  it('detecta la misma búsqueda en la misma zona, sin importar mayúsculas', () => {
    expect(hasZoneAlert(alerts, 'Bombona Gas', 'casacoima')).toBe(true)
  })
  it('otra zona o otro texto no cuenta', () => {
    expect(hasZoneAlert(alerts, 'bombona gas', 'Piar')).toBe(false)
    expect(hasZoneAlert(alerts, 'plomero', 'Casacoima')).toBe(false)
    expect(hasZoneAlert([], 'gas', 'Casacoima')).toBe(false)
  })
})
