import { describe, it, expect } from 'vitest'
import { MAX_FAVORITES, parseStoredFavorites, toggleFavoriteId } from '~/utils/favorites'

describe('parseStoredFavorites', () => {
  it('lee una lista válida sin repetidos', () => {
    expect(parseStoredFavorites('["a","b","a"]')).toEqual(['a', 'b'])
  })
  it('ignora datos rotos o de otro tipo', () => {
    expect(parseStoredFavorites(null)).toEqual([])
    expect(parseStoredFavorites('no es json')).toEqual([])
    expect(parseStoredFavorites('{"a":1}')).toEqual([])
    expect(parseStoredFavorites('[1,null,"ok",""]')).toEqual(['ok'])
  })
  it('descarta ids absurdamente largos y respeta el tope', () => {
    expect(parseStoredFavorites(JSON.stringify(['x'.repeat(65), 'ok']))).toEqual(['ok'])
    const many = Array.from({ length: MAX_FAVORITES + 50 }, (_, i) => `p${i}`)
    expect(parseStoredFavorites(JSON.stringify(many))).toHaveLength(MAX_FAVORITES)
  })
})

describe('toggleFavoriteId', () => {
  it('agrega al principio', () => {
    expect(toggleFavoriteId(['a'], 'b')).toEqual({ ids: ['b', 'a'], added: true })
  })
  it('quita si ya estaba', () => {
    expect(toggleFavoriteId(['b', 'a'], 'b')).toEqual({ ids: ['a'], added: false })
  })
  it('no pasa del tope', () => {
    const full = Array.from({ length: MAX_FAVORITES }, (_, i) => `p${i}`)
    const res = toggleFavoriteId(full, 'nuevo')
    expect(res.ids).toHaveLength(MAX_FAVORITES)
    expect(res.ids[0]).toBe('nuevo')
  })
  it('no modifica la lista original', () => {
    const base = ['a']
    toggleFavoriteId(base, 'b')
    expect(base).toEqual(['a'])
  })
})
