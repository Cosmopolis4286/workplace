import { describe, it, expect } from 'vitest'
import {
  parseSearchCart,
  serializeSearchCart,
  SEARCH_CART_MAX_AGE_MS,
} from '../../utils/searchCart'

const product = (id: string, price = 3) => ({
  id, price, name: id, commerce: { id: 'c1', name: 'Bodega' },
})

describe('carrito de búsqueda guardado', () => {
  it('guarda y recupera las líneas', () => {
    const raw = serializeSearchCart([{ product: product('p1'), quantity: 2 }], 1000)
    const items = parseSearchCart(raw, 2000)
    expect(items).toHaveLength(1)
    expect(items[0].quantity).toBe(2)
    expect(items[0].product.id).toBe('p1')
  })

  it('sin datos o con datos corruptos devuelve vacío', () => {
    expect(parseSearchCart(null)).toEqual([])
    expect(parseSearchCart('{no es json')).toEqual([])
    expect(parseSearchCart('{"items":"x","savedAt":1}', 2)).toEqual([])
    expect(parseSearchCart('[]')).toEqual([])
  })

  it('descarta un carrito demasiado viejo', () => {
    const raw = serializeSearchCart([{ product: product('p1'), quantity: 1 }], 1000)
    expect(parseSearchCart(raw, 1000 + SEARCH_CART_MAX_AGE_MS + 1)).toEqual([])
    expect(parseSearchCart(raw, 1000 + SEARCH_CART_MAX_AGE_MS)).toHaveLength(1)
  })

  it('ignora líneas inválidas, repetidas y limita la cantidad', () => {
    const raw = JSON.stringify({
      savedAt: 1000,
      items: [
        { product: product('ok'), quantity: 500 },
        { product: product('ok'), quantity: 1 },
        { product: { id: 'sin-precio', commerce: { id: 'c1', name: 'x' } }, quantity: 1 },
        { product: { id: 'sin-tienda', price: 1 }, quantity: 1 },
        { product: product('cero'), quantity: 0 },
        { product: product('nan'), quantity: 'abc' },
        null,
      ],
    })
    const items = parseSearchCart(raw, 2000)
    expect(items.map(i => i.product.id)).toEqual(['ok'])
    expect(items[0].quantity).toBe(99)
  })
})
