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

import { reorderIdFromQuery } from '../../utils/reorder'

describe('reorderIdFromQuery', () => {
  it('acepta un id con forma de id (uuid)', () => {
    expect(reorderIdFromQuery('3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c')).toBe('3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c')
  })
  it('toma el primero si viene repetido', () => {
    expect(reorderIdFromQuery(['abcdef12-3456', 'otro-id-12345'])).toBe('abcdef12-3456')
  })
  it('rechaza lo que no parece un id', () => {
    for (const bad of [undefined, null, '', 'corto', '../../etc/passwd', 'a b c d e f g h', '<script>alert(1)</script>', 'x'.repeat(65), 42]) {
      expect(reorderIdFromQuery(bad)).toBeNull()
    }
  })
})
