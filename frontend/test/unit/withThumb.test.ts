import { describe, expect, it } from 'vitest'
import { withThumb } from '~/utils/assetThumb'

describe('withThumb', () => {
  it('pide miniatura de las fotos de /uploads (URL absoluta o relativa)', () => {
    expect(withThumb('http://api.test/uploads/products/a.jpg', 640)).toBe('http://api.test/uploads/products/a.jpg?w=640')
    expect(withThumb('/uploads/avatars/b.PNG', 160)).toBe('/uploads/avatars/b.PNG?w=160')
    expect(withThumb('https://x.test/uploads/c.webp', 320)).toBe('https://x.test/uploads/c.webp?w=320')
  })

  it('deja igual lo que no es una foto de /uploads o ya trae parámetros', () => {
    for (const u of ['https://cdn.test/foto.jpg', 'http://api.test/uploads/a.gif', 'http://api.test/uploads/a.jpg?w=96',
      'data:image/png;base64,AAAA', 'blob:http://x/uuid', 'http://api.test/uploads/doc.pdf']) {
      expect(withThumb(u, 640)).toBe(u)
    }
  })

  it('sin URL devuelve undefined', () => {
    expect(withThumb(null, 160)).toBeUndefined()
    expect(withThumb('', 160)).toBeUndefined()
  })
})
