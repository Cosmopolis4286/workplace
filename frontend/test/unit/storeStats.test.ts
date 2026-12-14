import { describe, expect, it } from 'vitest'
import { conversionText, storeDelta } from '../../utils/storeStats'

describe('storeDelta', () => {
  it('sin datos en ningún periodo no muestra nada', () => {
    expect(storeDelta(0, 0)).toBeNull()
  })
  it('crecimiento y caída en porcentaje', () => {
    expect(storeDelta(15, 10)).toEqual({ dir: 'up', label: '+50 %' })
    expect(storeDelta(5, 10)).toEqual({ dir: 'down', label: '−50 %' })
    expect(storeDelta(10, 10)).toEqual({ dir: 'flat', label: '0 %' })
  })
  it('si antes no había nada, es nuevo (sin dividir por cero)', () => {
    expect(storeDelta(3, 0)).toEqual({ dir: 'new', label: 'Nuevo' })
  })
  it('caer a cero es −100 %', () => {
    expect(storeDelta(0, 4)).toEqual({ dir: 'down', label: '−100 %' })
  })
})

describe('conversionText', () => {
  it('sin visitas no inventa una tasa', () => {
    expect(conversionText(null)).toBe('Sin visitas todavía')
  })
  it('usa coma decimal', () => {
    expect(conversionText(3.2)).toBe('3,2 pedidos por cada 100 visitas')
    expect(conversionText(0)).toBe('0 pedidos por cada 100 visitas')
  })
})
