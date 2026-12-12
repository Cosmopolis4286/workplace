import { describe, it, expect } from 'vitest'
import { buildProductHtml, buildStoreHtml, parseProductPath, parseStorePath } from '../../server/utils/store-seo'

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

describe('product-seo', () => {
  it('solo acepta /loja/:slug/p/:id con caracteres válidos', () => {
    expect(parseProductPath('/loja/luz/p/abc-123')).toEqual({ slug: 'luz', id: 'abc-123' })
    expect(parseProductPath('/loja/luz/p/abc-123/?x=1')).toEqual({ slug: 'luz', id: 'abc-123' })
    expect(parseProductPath('/loja/luz')).toBeNull()
    expect(parseProductPath('/loja/luz/p/../x')).toBeNull()
    expect(parseProductPath('/loja/luz/p/a%20b')).toBeNull()
  })

  it('genera Product con oferta, canónica y escapa el contenido', () => {
    const html = buildProductHtml({
      ...base,
      slug: 'luz',
      product: {
        id: 'p1',
        name: 'Pizza </script><b>',
        description: 'Con queso',
        price: '12.5',
        image: '/uploads/p.png',
        category: { name: 'Comida' },
        commerce: { name: 'Luz', slug: 'luz', settings: { currency: 'VES' } },
      },
    })
    expect(html).toContain('<link rel="canonical" href="https://x.app/loja/luz/p/p1">')
    expect(html).toContain('"@type":"Product"')
    expect(html).toContain('"price":"12.50"')
    expect(html).toContain('"priceCurrency":"VES"')
    expect(html).toContain('https://api.x.app/uploads/p.png')
    expect(html).not.toContain('</script><b>')
  })
})
