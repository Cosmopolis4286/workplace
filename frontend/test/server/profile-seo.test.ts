import { describe, it, expect } from 'vitest'
import { buildProfileHtml, escapeHtml, isCrawler, parseProfilePath } from '../../server/utils/profile-seo'

describe('profile-seo', () => {
  it('detecta rastreadores y vistas previas, no navegadores', () => {
    expect(isCrawler('facebookexternalhit/1.1')).toBe(true)
    expect(isCrawler('WhatsApp/2.23 A')).toBe(true)
    expect(isCrawler('Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537')).toBe(false)
    expect(isCrawler(undefined)).toBe(false)
  })

  it('solo acepta rutas /p/:username con caracteres válidos', () => {
    expect(parseProfilePath('/p/ana')).toBe('ana')
    expect(parseProfilePath('/p/ana/')).toBe('ana')
    expect(parseProfilePath('/p/ana?review=1')).toBe('ana')
    expect(parseProfilePath('/p/../etc')).toBeNull()
    expect(parseProfilePath('/p/a/b')).toBeNull()
    expect(parseProfilePath('/loja/ana')).toBeNull()
  })

  it('escapa HTML y no deja romper el bloque JSON-LD', () => {
    expect(escapeHtml('<b>"x"</b>')).toBe('&lt;b&gt;&quot;x&quot;&lt;/b&gt;')
    const html = buildProfileHtml({
      profile: { username: 'ana', firstName: '</script><img src=x>', lastName: 'P', rating: 4.5, reviewsCount: 3 },
      siteUrl: 'https://x.app',
      assetBase: 'https://api.x.app',
    })
    expect(html).not.toContain('</script><img')
    expect(html.match(/<\/script>/g)?.length).toBe(1)
    expect(html).toContain('"ratingValue":4.5')
  })

  it('usa og:image del avatar y canonical del perfil', () => {
    const html = buildProfileHtml({
      profile: { username: 'ana', firstName: 'Ana', lastName: 'P', avatar: '/uploads/a.png' },
      siteUrl: 'https://x.app',
      assetBase: 'https://api.x.app',
    })
    expect(html).toContain('og:image" content="https://api.x.app/uploads/a.png"')
    expect(html).toContain('rel="canonical" href="https://x.app/p/ana"')
    expect(html).not.toContain('aggregateRating')
  })
})
