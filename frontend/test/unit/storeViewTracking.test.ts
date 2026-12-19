import { describe, it, expect, vi } from 'vitest'
import { claimView, trackStoreContact, trackStoreView, viewKey } from '../../utils/storeViewTracking'

function memoryStorage() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

describe('storeViewTracking', () => {
  it('distingue la tienda de cada producto', () => {
    expect(viewKey('luz')).toBe('wp_view_luz')
    expect(viewKey('luz', 'p1')).toBe('wp_view_luz_p1')
  })

  it('cuenta una sola vez por sesión', () => {
    const s = memoryStorage()
    expect(claimView(s, 'k')).toBe(true)
    expect(claimView(s, 'k')).toBe(false)
  })

  it('sin storage o con storage roto igual cuenta', () => {
    expect(claimView(null, 'k')).toBe(true)
    const broken = { getItem: () => { throw new Error('x') }, setItem: () => { throw new Error('x') } }
    expect(claimView(broken, 'k')).toBe(true)
  })

  it('envía la visita de tienda y la de producto, y no repite', async () => {
    const send = vi.fn().mockResolvedValue(undefined)
    const storage = memoryStorage()
    expect(await trackStoreView({ slug: 'luz', storage, send })).toBe(true)
    expect(await trackStoreView({ slug: 'luz', storage, send })).toBe(false)
    expect(await trackStoreView({ slug: 'luz', productId: 'p1', storage, send })).toBe(true)
    expect(send).toHaveBeenNthCalledWith(1, '/catalog/store/luz/view', {})
    expect(send).toHaveBeenNthCalledWith(2, '/catalog/store/luz/view', { productId: 'p1' })
  })

  it('un error de red no se propaga', async () => {
    const send = vi.fn().mockRejectedValue(new Error('offline'))
    await expect(trackStoreView({ slug: 'luz', storage: null, send })).resolves.toBe(true)
  })
})

describe('trackStoreContact', () => {
  it('envía un solo contacto por tienda y sesión', async () => {
    const storage = memoryStorage()
    const send = vi.fn().mockResolvedValue(undefined)
    expect(await trackStoreContact({ slug: 'luz', storage, send })).toBe(true)
    expect(await trackStoreContact({ slug: 'luz', storage, send })).toBe(false)
    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith('/catalog/store/luz/contact', {})
  })
  it('un fallo de red no rompe nada', async () => {
    const send = vi.fn().mockRejectedValue(new Error('x'))
    await expect(trackStoreContact({ slug: 'luz', storage: memoryStorage(), send })).resolves.toBe(true)
  })
})
