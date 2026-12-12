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
})
