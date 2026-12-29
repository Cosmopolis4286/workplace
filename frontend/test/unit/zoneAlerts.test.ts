import { describe, it, expect } from 'vitest'
import { hasZoneAlert, zoneAlertPlace, zoneAlertText } from '../../utils/zoneAlerts'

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

describe('alertas por parroquia', () => {
  const rows = [
    { query: 'gas', municipality: 'Casacoima', parish: '' },
    { query: 'plomero', municipality: 'Casacoima', parish: 'El Triunfo' },
  ]
  it('la misma búsqueda en otra parroquia no cuenta como repetida', () => {
    expect(hasZoneAlert(rows, 'gas', 'Casacoima')).toBe(true)
    expect(hasZoneAlert(rows, 'gas', 'Casacoima', 'El Triunfo')).toBe(false)
    expect(hasZoneAlert(rows, 'plomero', 'casacoima', ' el triunfo ')).toBe(true)
    expect(hasZoneAlert(rows, 'plomero', 'Casacoima')).toBe(false)
  })
  it('muestra la parroquia si la hay', () => {
    expect(zoneAlertPlace(rows[0])).toBe('Casacoima')
    expect(zoneAlertPlace(rows[1])).toBe('El Triunfo, Casacoima')
  })
})
