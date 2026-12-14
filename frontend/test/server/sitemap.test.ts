import { describe, it, expect } from 'vitest'
import { buildRobotsTxt, buildSitemapXml } from '../../server/utils/sitemap'

describe('sitemap', () => {
  it('lista portada, tiendas y perfiles con lastmod, y descarta valores raros', () => {
    const xml = buildSitemapXml('https://x.app', {
      stores: [{ slug: 'luz', updatedAt: '2026-12-01T00:00:00Z' }, { slug: '../etc' }, { slug: 'a b' }],
      profiles: [{ username: 'ana.p' }, { username: '<script>' }],
    })
    expect(xml).toContain('<loc>https://x.app/</loc>')
    expect(xml).toContain('<loc>https://x.app/loja/luz</loc><lastmod>2026-12-01</lastmod>')
    expect(xml).toContain('<loc>https://x.app/p/ana.p</loc>')
    expect(xml).not.toContain('etc')
    expect(xml).not.toContain('script')
  })

  it('robots.txt apunta al sitemap y excluye las áreas con sesión', () => {
    const txt = buildRobotsTxt('https://x.app')
    expect(txt).toContain('Allow: /loja/')
    expect(txt).toContain('Disallow: /dashboard')
    expect(txt).toContain('Sitemap: https://x.app/sitemap.xml')
    expect(buildRobotsTxt('')).not.toContain('Sitemap:')
  })

  it('incluye las páginas de producto y descarta ids o slugs inválidos', () => {
    const xml = buildSitemapXml('https://x.app', {
      stores: [],
      profiles: [],
      products: [
        { id: 'abc-123', slug: 'luz', updatedAt: '2026-12-03T00:00:00Z' },
        { id: '../x', slug: 'luz' },
        { id: 'ok', slug: 'a b' },
      ],
    })
    expect(xml).toContain('<loc>https://x.app/loja/luz/p/abc-123</loc><lastmod>2026-12-03</lastmod>')
    expect(xml).not.toContain('../x')
    expect(xml.match(/<url>/g)).toHaveLength(3) // portada + explorar + 1 producto
  })

  it('un backend anterior sin productos sigue funcionando', () => {
    expect(() => buildSitemapXml('https://x.app', { stores: [], profiles: [] })).not.toThrow()
  })
})
