import { describe, it, expect } from 'vitest'
import { buildNexoHtml, parseNexoPath } from '../../server/utils/nexo-seo'

const ID = 'a1b4fb86-6660-40ed-8636-8ba6e3b76951'
const base = { siteUrl: 'https://x.app', assetBase: 'https://api.x.app' }

describe('vista previa de Nexo', () => {
  it('solo acepta /nexo/:uuid; no las otras rutas de Nexo', () => {
    expect(parseNexoPath(`/nexo/${ID}`)).toBe(ID)
    expect(parseNexoPath(`/nexo/${ID}/?resolver=1`)).toBe(ID)
    expect(parseNexoPath('/nexo')).toBeNull()
    expect(parseNexoPath('/nexo/capitan')).toBeNull()
    expect(parseNexoPath('/nexo/alertas')).toBeNull()
    expect(parseNexoPath('/nexo/vecino/' + ID)).toBeNull()
    expect(parseNexoPath('/nexo/../etc')).toBeNull()
  })

  it('arma título con el tipo, zona, foto y noindex', () => {
    const html = buildNexoHtml({
      ...base,
      post: { id: ID, type: 'NEED', title: 'Necesito un plomero', body: 'Para esta semana', municipality: 'Casacoima', parish: 'El Triunfo', photos: ['/uploads/community/a.jpg'], authorName: 'Luis' },
    })
    expect(html).toContain('<meta property="og:title" content="🙋 Necesito: Necesito un plomero">')
    expect(html).toContain('El Triunfo, Casacoima')
    expect(html).toContain('por Luis')
    expect(html).toContain('<meta property="og:image" content="https://api.x.app/uploads/community/a.jpg">')
    expect(html).toContain('summary_large_image')
    expect(html).toContain(`<link rel="canonical" href="https://x.app/nexo/${ID}">`)
    expect(html).toContain('<meta name="robots" content="noindex">')
  })

  it('muestra el precio en lo que se vende, marca lo resuelto y sin foto usa tarjeta chica', () => {
    const html = buildNexoHtml({ ...base, post: { id: ID, type: 'SELL', title: 'Nevera', priceUsd: 80, municipality: 'Casacoima', status: 'RESOLVED' } })
    expect(html).toContain('🏷️ Vendo: Nevera ($80')
    expect(html).toContain('Ya resuelto')
    expect(html).not.toContain('og:image')
    expect(html).toContain('content="summary"')
  })

  it('escapa el contenido de los vecinos', () => {
    const html = buildNexoHtml({ ...base, post: { id: ID, type: 'NOTICE', title: 'Hola <script>x</script> "a"', body: '<img src=x onerror=1>' } })
    expect(html).not.toContain('<script>x')
    expect(html).not.toContain('<img src=x')
    expect(html).toContain('&lt;script&gt;')
  })

  it('recorta la descripción a 200 caracteres', () => {
    const html = buildNexoHtml({ ...base, post: { id: ID, type: 'NOTICE', title: 't', body: 'palabra '.repeat(100) } })
    const m = /<meta name="description" content="([^"]*)">/.exec(html)!
    expect(m[1].length).toBeLessThanOrEqual(200)
    expect(m[1].endsWith('…')).toBe(true)
  })
})
