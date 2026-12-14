import { describe, expect, it } from 'vitest'
import { BUSINESS_SETTINGS_LINK, buildChecklist, nextStep, progressPct } from '../../utils/storeChecklist'

const full = { slug: 'x', description: 'd', address: 'a', phone: '1', latitude: 1, longitude: 2, isPublic: true, productCount: 3 }

describe('buildChecklist', () => {
  it('una tienda completa no tiene pendientes', () => {
    const items = buildChecklist(full)
    expect(items.every((i) => i.done)).toBe(true)
    expect(nextStep(items)).toBeNull()
    expect(progressPct(items)).toBe(100)
  })
  it('los datos del negocio llevan a la pestaña Mi negocio, no a Cuenta', () => {
    const items = buildChecklist({ productCount: 0 })
    const settings = items.filter((i) => ['slug', 'description', 'contact', 'map'].includes(i.key))
    expect(settings.every((i) => i.to === BUSINESS_SETTINGS_LINK)).toBe(true)
    expect(BUSINESS_SETTINGS_LINK).toContain('seccion=negocio')
    expect(items.find((i) => i.key === 'product')!.to).toBe('/menu')
  })
  it('publicar se resuelve en la misma página', () => {
    const item = buildChecklist({ ...full, isPublic: false }).find((i) => i.key === 'visible')!
    expect(item.done).toBe(false)
    expect(item.action).toBe('publish')
    expect(item.to).toBeUndefined()
  })
  it('dirección y teléfono se piden los dos, y el espacio en blanco no cuenta', () => {
    expect(buildChecklist({ ...full, phone: '' }).find((i) => i.key === 'contact')!.done).toBe(false)
    expect(buildChecklist({ ...full, description: '   ' }).find((i) => i.key === 'description')!.done).toBe(false)
  })
  it('el mapa exige latitud y longitud (0 es válido)', () => {
    expect(buildChecklist({ ...full, latitude: 0, longitude: 0 }).find((i) => i.key === 'map')!.done).toBe(true)
    expect(buildChecklist({ ...full, longitude: null }).find((i) => i.key === 'map')!.done).toBe(false)
  })
  it('el siguiente paso es el primer pendiente y el avance sube con lo hecho', () => {
    const items = buildChecklist({ ...full, address: '', latitude: null })
    expect(nextStep(items)!.key).toBe('contact')
    expect(progressPct(items)).toBe(67)
  })
})
