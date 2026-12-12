import { describe, it, expect } from 'vitest'
import { buildStoreHtml, parseStorePath } from '../../server/utils/store-seo'

const base = { siteUrl: 'https://x.app', assetBase: 'https://api.x.app' }

describe('store-seo', () => {
  it('solo acepta rutas /loja/:slug con caracteres válidos', () => {
    expect(parseStorePath('/loja/mi-tienda')).toBe('mi-tienda')
    expect(parseStorePath('/loja/mi-tienda/')).toBe('mi-tienda')
    expect(parseStorePath('/loja/mi-tienda?intent=checkout')).toBe('mi-tienda')
    expect(parseStorePath('/loja/../etc')).toBeNull()
    expect(parseStorePath('/loja/a/b')).toBeNull()
    expect(parseStorePath('/p/ana')).toBeNull()
  })

  it('arma título, descripción, canonical y og:image de la tienda', () => {
    const html = buildStoreHtml({
      store: { name: 'Panadería Luz', slug: 'luz', productCount: 12, user: { avatar: '/uploads/l.png' } },
      ...base,
    })
    expect(html).toContain('<title>Panadería Luz | WorkPlace</title>')
    expect(html).toContain('12 productos')
    expect(html).toContain('rel="canonical" href="https://x.app/loja/luz"')
    expect(html).toContain('og:image" content="https://api.x.app/uploads/l.png"')
    expect(html).toContain('"@type":"Store"')
  })

  it('escapa HTML y no deja romper el bloque JSON-LD', () => {
    const html = buildStoreHtml({
      store: { name: '</script><img src=x>', slug: 'x', avgRating: 4.5, reviewsCount: 3 },
      ...base,
    })
    expect(html).not.toContain('</script><img')
    expect(html.match(/<\/script>/g)?.length).toBe(1)
    expect(html).toContain('"ratingValue":4.5')
  })

  it('recorta descripciones largas y omite la calificación sin reseñas', () => {
    const html = buildStoreHtml({
      store: { name: 'T', slug: 't', description: 'a'.repeat(500), avgRating: 5, reviewsCount: 0 },
      ...base,
    })
    expect(html).toContain('…')
    expect(html).not.toContain('aggregateRating')
  })
})

describe('store-seo datos estructurados enriquecidos', () => {
  it('incluye teléfono, horario, redes y reseñas válidas', () => {
    const html = buildStoreHtml({
      store: {
        name: 'Luz', slug: 'luz', phone: '+58 412 0000000', city: 'Caracas', country: 'Venezuela',
        businessHours: { timezone: 'America/Caracas', days: { mon: [{ open: '08:00', close: '17:00' }], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] } },
        socialLinks: { instagram: 'luzpan', tiktok: 'javascript:alert(1)' },
      },
      reviews: [
        { rating: 5, comment: 'Excelente', createdAt: '2026-12-01T10:00:00Z', author: { firstName: 'Ana', lastName: 'P' } },
        { rating: 9, comment: 'inválida' },
      ],
      ...base,
    })
    expect(html).toContain('"telephone":"+58 412 0000000"')
    expect(html).toContain('"dayOfWeek":"Monday"')
    expect(html).toContain('"opens":"08:00"')
    expect(html).toContain('https://instagram.com/luzpan')
    expect(html).not.toContain('javascript:')
    expect(html).toContain('"reviewBody":"Excelente"')
    expect(html).not.toContain('inválida')
    expect(html).toContain('"address":"Caracas, Venezuela"')
  })
})

describe('store-seo dirección', () => {
  it('no repite la ciudad que ya viene en la dirección', () => {
    const html = buildStoreHtml({
      store: { name: 'L', slug: 'l', address: 'Av. Miranda, Chacao', city: 'Chacao', state: 'Miranda' },
      ...base,
    })
    expect(html).toContain('"address":"Av. Miranda, Chacao"')
  })
})
