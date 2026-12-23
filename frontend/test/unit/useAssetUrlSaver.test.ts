import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

const enabled = ref(false)
vi.mock('nuxt/app', () => ({ useRuntimeConfig: () => ({ public: { apiUrl: 'https://playrke.com/api' } }) }))
vi.mock('~/composables/core/useDataSaver', () => ({ useDataSaver: () => ({ enabled }) }))

import { useAssetUrl } from '../../composables/core/useAssetUrl'

const IMG = '/uploads/products/a.jpg'
const BASE = 'https://playrke.com'

describe('getAssetUrl con el modo ahorro de datos', () => {
  beforeEach(() => { enabled.value = false })

  it('sin ahorro todo queda como antes', () => {
    const { getAssetUrl } = useAssetUrl()
    expect(getAssetUrl(IMG)).toBe(`${BASE}${IMG}`)
    expect(getAssetUrl(IMG, { width: 640 })).toBe(`${BASE}${IMG}?w=640`)
  })

  it('con ahorro pide miniatura aunque no se haya pedido ancho', () => {
    enabled.value = true
    const { getAssetUrl } = useAssetUrl()
    expect(getAssetUrl(IMG)).toBe(`${BASE}${IMG}?w=640`)
  })

  it('con ahorro baja un escalón lo que ya tenía ancho y no toca avatares chicos', () => {
    enabled.value = true
    const { getAssetUrl } = useAssetUrl()
    expect(getAssetUrl(IMG, { width: 960 })).toBe(`${BASE}${IMG}?w=640`)
    expect(getAssetUrl(IMG, { width: 640 })).toBe(`${BASE}${IMG}?w=320`)
    expect(getAssetUrl(IMG, { width: 160 })).toBe(`${BASE}${IMG}?w=160`)
  })

  it('original: true sigue dando la foto completa (enlaces «ver foto», metadatos)', () => {
    enabled.value = true
    const { getAssetUrl } = useAssetUrl()
    expect(getAssetUrl(IMG, { original: true })).toBe(`${BASE}${IMG}`)
  })

  it('no inventa miniaturas para GIF, otras rutas ni URLs absolutas', () => {
    enabled.value = true
    const { getAssetUrl } = useAssetUrl()
    expect(getAssetUrl('/uploads/x.gif')).toBe(`${BASE}/uploads/x.gif`)
    expect(getAssetUrl('/otra/x.jpg')).toBe(`${BASE}/otra/x.jpg`)
    expect(getAssetUrl('https://cdn.x.com/a.jpg')).toBe('https://cdn.x.com/a.jpg')
    expect(getAssetUrl(null)).toBeNull()
  })

  it('cambiar el modo cambia las URLs en la siguiente llamada (reactivo)', () => {
    const { getAssetUrl } = useAssetUrl()
    expect(getAssetUrl(IMG)).toBe(`${BASE}${IMG}`)
    enabled.value = true
    expect(getAssetUrl(IMG)).toBe(`${BASE}${IMG}?w=640`)
  })
})
