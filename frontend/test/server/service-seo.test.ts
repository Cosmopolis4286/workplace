import { describe, it, expect } from 'vitest'
import { buildServiceHtml, parseServicePath } from '../../server/utils/service-seo'
import { buildSitemapXml } from '../../server/utils/sitemap'
import { isPublicRoute } from '../../utils/publicRoutes'

describe('service SEO', () => {
  it('solo acepta rutas /servicio/:id con la forma esperada', () => {
    expect(parseServicePath('/servicio/abc-123')).toBe('abc-123')
    expect(parseServicePath('/servicio/abc-123?x=1')).toBe('abc-123')
    expect(parseServicePath('/servicio/../etc')).toBeNull()
    expect(parseServicePath('/loja/abc')).toBeNull()
  })

  it('genera metaetiquetas y datos estructurados, escapando el contenido', () => {
    const html = buildServiceHtml({
      service: { id: 's1', name: 'Logo <b>pro</b>', price: 60, images: ['/uploads/a.png'], user: { firstName: 'Ana', lastName: 'R', city: 'El Triunfo', rating: 5, reviewsCount: 2 } },
      siteUrl: 'https://x.app',
      assetBase: 'https://api.x.app',
    })
    expect(html).toContain('<link rel="canonical" href="https://x.app/servicio/s1">')
    expect(html).toContain('"@type":"Service"')
    expect(html).toContain('"areaServed":"El Triunfo"')
    expect(html).not.toContain('<b>pro</b>')
  })

  it('el sitemap incluye /explorar y los servicios válidos', () => {
    const xml = buildSitemapXml('https://x.app', { stores: [], profiles: [], services: [{ id: 's1' }, { id: '../x' }] })
    expect(xml).toContain('https://x.app/explorar')
    expect(xml).toContain('https://x.app/servicio/s1')
    expect(xml).not.toContain('../x')
  })

  it('/explorar es una ruta pública', () => {
    expect(isPublicRoute('/explorar')).toBe(true)
  })
})
