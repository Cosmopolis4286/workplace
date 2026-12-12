import { describe, it, expect } from 'vitest'
import { thumbQuery } from '../../utils/assetThumb'

describe('thumbQuery', () => {
  it('pide miniatura solo de imágenes jpg/png/webp bajo /uploads', () => {
    expect(thumbQuery('/uploads/posts/a.jpg', 320)).toBe('?w=320')
    expect(thumbQuery('/uploads/avatars/b.PNG', 160)).toBe('?w=160')
    expect(thumbQuery('/uploads/products/c.webp', 640)).toBe('?w=640')
  })
  it('no toca GIF, video, rutas ajenas, URLs con query ni sin ancho', () => {
    expect(thumbQuery('/uploads/posts/a.gif', 320)).toBe('')
    expect(thumbQuery('/uploads/posts/a.mp4', 320)).toBe('')
    expect(thumbQuery('/img/logo.png', 320)).toBe('')
    expect(thumbQuery('/uploads/posts/a.jpg?v=2', 320)).toBe('')
    expect(thumbQuery('/uploads/posts/a.jpg')).toBe('')
  })
})
