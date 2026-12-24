import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const config = readFileSync(resolve(__dirname, '../../nuxt.config.ts'), 'utf8')
const rules = [...config.matchAll(/'(\/[^']*)':\s*\{([^}]*)\}/g)].map(([, route, body]) => ({ route, body }))
const prerendered = rules.filter((r) => /prerender:\s*true/.test(r.body)).map((r) => r.route)

// Página de Nuxt que corresponde a una ruta (sin rutas dinámicas).
const pageFile = (route: string) => {
  const name = route === '/' ? 'index' : route.slice(1)
  return ['(public)', '(business)', '(auth)', '(top)'].map((g) => resolve(__dirname, `../../pages/${g}/${name}.vue`)).find(existsSync)
}

describe('rutas prerenderizadas', () => {
  it('la app sigue siendo SPA por defecto y solo se prerenderizan las públicas', () => {
    expect(rules.find((r) => r.route === '/**')?.body).toMatch(/ssr:\s*false/)
    expect(prerendered.sort()).toEqual(['/', '/download', '/privacy', '/support', '/terms'])
  })

  it.each(prerendered)('%s es una página pública con layout fijo y sin datos de sesión', (route) => {
    const file = pageFile(route)
    expect(file, `no se encontró la página de ${route}`).toBeTruthy()
    const src = readFileSync(file!, 'utf8')
    // Si el layout dependiera de la sesión, el HTML prerenderizado no coincidiría al hidratar.
    expect(src).not.toMatch(/isAuthenticated|useAuth\(/)
    expect(src).not.toMatch(/middleware:\s*['"[]/)
  })

  it('el CSS no se incrusta en el HTML (pesaba ~700 KB en cada ruta)', () => {
    expect(config).toMatch(/inlineStyles:\s*false/)
  })

  it('la compilación estática (APK) no prerenderiza ni usa SSR: index.html debe ser el shell', () => {
    expect(config).toMatch(/const isStaticBuild = process\.argv\.includes\('generate'\)/)
    expect(config).toMatch(/ssr:\s*!isStaticBuild/)
    expect(config).toMatch(/routeRules:\s*isStaticBuild \? \{\} :/)
  })

  it('el service worker de la web usa un shell propio (/200.html), no la portada', () => {
    expect(config).toMatch(/navigateFallback:\s*isStaticBuild \? '\/' : '\/200\.html'/)
    expect(config).toMatch(/routes:\s*\['\/200\.html'\]/)
  })
})

describe('tamaño del CSS', () => {
  it('el safelist de Tailwind no fuerza los gradientes from-/via-/to- (sumaban ~510 KB)', () => {
    const tw = readFileSync(resolve(__dirname, '../../tailwind.config.js'), 'utf8')
    const safelist = tw.slice(tw.indexOf('safelist:'), tw.indexOf('theme:'))
    expect(safelist).not.toMatch(/from\|to\|via|from\|via\|to/)
  })
})

