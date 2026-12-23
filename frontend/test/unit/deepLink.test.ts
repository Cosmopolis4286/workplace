import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DEEP_LINK_PATH_PREFIXES, deepLinkTarget } from '../../utils/deepLink'

describe('deepLinkTarget', () => {
  it('devuelve la ruta interna con su query para enlaces nuestros', () => {
    expect(deepLinkTarget('https://playrke.com/loja/abasto-ana')).toBe('/loja/abasto-ana')
    expect(deepLinkTarget('https://playrke.com/loja/abasto-ana/p/12?x=1')).toBe('/loja/abasto-ana/p/12?x=1')
    expect(deepLinkTarget('https://playrke.com/register?ref=ABC23XYZ')).toBe('/register?ref=ABC23XYZ')
    expect(deepLinkTarget('https://playrke.com/reset-password?token=t')).toBe('/reset-password?token=t')
    expect(deepLinkTarget('https://playrke.com/p/ana')).toBe('/p/ana')
  })

  it('rechaza otros hosts, esquemas y rutas', () => {
    expect(deepLinkTarget('https://evil.com/loja/x')).toBeNull()
    expect(deepLinkTarget('http://playrke.com/loja/x')).toBeNull()
    expect(deepLinkTarget('javascript:alert(1)')).toBeNull()
    expect(deepLinkTarget('https://playrke.com/users')).toBeNull()
    expect(deepLinkTarget('https://playrke.com/lojax')).toBeNull()
    expect(deepLinkTarget('https://playrke.com/')).toBeNull()
    expect(deepLinkTarget('no es una url')).toBeNull()
  })

  it('el manifest declara exactamente los mismos prefijos', () => {
    const manifest = readFileSync(resolve(__dirname, '../../android-backup/AndroidManifest.xml'), 'utf8')
    // pathPrefix="/register" y pathPattern="/loja/.*" declaran la misma ruta base.
    const declared = [...manifest.matchAll(/android:path(?:Prefix|Pattern)="([^"]+)"/g)].map((m) => m[1].replace(/\/\.\*$/, ''))
    expect([...declared].sort()).toEqual([...DEEP_LINK_PATH_PREFIXES].sort())
    // Las rutas con subruta usan pathPattern: el prefijo de texto de Android
    // capturaría /pricing o /privacy con "/p".
    expect(manifest).not.toMatch(/pathPrefix="\/p(ro)?"/)
  })
})
