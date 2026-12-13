import { describe, it, expect } from 'vitest'
import { toProductPayload } from '../../utils/productPayload'
import { fromLocalInput, offerEndMissing, toLocalInput } from '../../utils/promo'

describe('toProductPayload', () => {
  const full = {
    id: 'p1', name: 'Pizza', price: 5, compareAtPrice: '8', cost: 2, stock: 3, minStock: 1, maxStock: 9,
    unit: 'unidad', status: 'AVAILABLE', categoryId: 'c1', tags: [], ingredients: [], allergens: [],
    // Campos del producto que la API no acepta en la edición:
    category: { id: 'c1', name: 'x' }, commerceId: 'k', sortOrder: 2, salesCount: 7, minMarginPct: null,
    createdAt: '2026-01-01', updatedAt: '2026-01-02', isBundle: false, bundleItems: [],
  }

  it('envía solo los campos editables', () => {
    const out = toProductPayload(full)
    for (const k of ['id', 'category', 'commerceId', 'sortOrder', 'salesCount', 'minMarginPct', 'createdAt', 'updatedAt', 'isBundle', 'bundleItems']) {
      expect(out).not.toHaveProperty(k)
    }
    expect(out).toMatchObject({ name: 'Pizza', price: 5, categoryId: 'c1', stock: 3 })
  })

  it('normaliza el precio anterior: vacío o 0 quita la oferta', () => {
    expect(toProductPayload({ ...full, compareAtPrice: '8' }).compareAtPrice).toBe(8)
    expect(toProductPayload({ ...full, compareAtPrice: '' }).compareAtPrice).toBeNull()
    expect(toProductPayload({ ...full, compareAtPrice: 0 }).compareAtPrice).toBeNull()
    expect(toProductPayload({ ...full, compareAtPrice: undefined }).compareAtPrice).toBeNull()
  })

  it('no inventa campos que el formulario no tiene', () => {
    expect(toProductPayload({ name: 'A', price: 1 })).not.toHaveProperty('stock')
  })

  it('la foto: ruta subida no se reenvía, URL nueva sí, vacío la quita', () => {
    expect(toProductPayload({ ...full, image: '/uploads/products/a.png' })).not.toHaveProperty('image')
    expect(toProductPayload({ ...full, image: 'https://x.com/a.jpg' }).image).toBe('https://x.com/a.jpg')
    expect(toProductPayload({ ...full, image: '' }).image).toBeNull()
    expect(toProductPayload({ ...full, image: null }).image).toBeNull()
    expect(toProductPayload({ ...full })).not.toHaveProperty('image')
  })

  it('la fecha de fin viaja como ISO con oferta y se anula sin oferta', () => {
    const local = '2030-05-01T10:30'
    expect(toProductPayload({ ...full, offerEndsAt: local }).offerEndsAt).toBe(new Date(local).toISOString())
    expect(toProductPayload({ ...full, compareAtPrice: '', offerEndsAt: local }).offerEndsAt).toBeNull()
    expect(toProductPayload({ ...full, offerEndsAt: '' }).offerEndsAt).toBeNull()
  })

  it('convierte la fecha entre la API y el campo del formulario', () => {
    expect(toLocalInput(null)).toBe('')
    expect(fromLocalInput('')).toBeNull()
    expect(fromLocalInput('basura')).toBeNull()
    expect(fromLocalInput(toLocalInput('2030-05-01T14:30:00.000Z'))).toBe('2030-05-01T14:30:00.000Z')
  })

  it('una oferta sin fecha futura se marca como faltante', () => {
    const now = new Date('2030-01-01T00:00').getTime()
    expect(offerEndMissing(8, '', now)).toBe(true)
    expect(offerEndMissing(8, '2029-12-31T00:00', now)).toBe(true)
    expect(offerEndMissing(8, '2030-01-02T00:00', now)).toBe(false)
    expect(offerEndMissing(null, '', now)).toBe(false)
  })
})
