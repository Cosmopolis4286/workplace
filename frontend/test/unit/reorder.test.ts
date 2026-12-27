import { describe, it, expect } from 'vitest'
import { reorderSummary } from '../../utils/reorder'

const base = { commerceName: 'Panadería Ana', items: [], unavailable: [], priceChanges: [] }

describe('reorderSummary', () => {
  it('todo disponible y al mismo precio: éxito sin avisos', () => {
    const r = reorderSummary({ ...base, items: [{ product: {}, quantity: 2 }, { product: {}, quantity: 1 }] })
    expect(r.kind).toBe('success')
    expect(r.title).toBe('2 productos de Panadería Ana en tu carrito')
    expect(r.detail).toBeUndefined()
  })

  it('singular cuando es un solo producto', () => {
    expect(reorderSummary({ ...base, items: [{ product: {}, quantity: 1 }] }).title).toBe('1 producto de Panadería Ana en tu carrito')
  })

  it('avisa de lo que ya no está y de los cambios de precio', () => {
    const r = reorderSummary({
      ...base,
      items: [{ product: {}, quantity: 1 }],
      unavailable: ['Pan de jamón', 'Quesillo'],
      priceChanges: [{ name: 'Pan', was: 1, now: 1.5 }],
    })
    expect(r.kind).toBe('warning')
    expect(r.detail).toContain('Ya no está disponible: Pan de jamón, Quesillo.')
    expect(r.detail).toContain('Pan ($1.00 → $1.50)')
  })

  it('si nada sigue disponible es un error, no un carrito vacío silencioso', () => {
    const r = reorderSummary({ ...base, unavailable: ['Pan'] })
    expect(r.kind).toBe('error')
    expect(r.title).toContain('Nada de ese pedido está disponible')
    expect(r.detail).toContain('Pan')
  })
})
