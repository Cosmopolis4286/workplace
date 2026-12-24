import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../..')
const css = readFileSync(resolve(root, 'assets/css/main.css'), 'utf8')

describe('fuente Inter local', () => {
  it('no se carga desde Google Fonts (bloquea el render y no funciona sin internet)', () => {
    expect(css).not.toMatch(/fonts\.googleapis|fonts\.gstatic/)
    const traefik = readFileSync(resolve(root, '../traefik/dynamic/middlewares.yml'), 'utf8')
    expect(traefik).not.toMatch(/fonts\.googleapis|fonts\.gstatic/)
  })

  it.each(['latin', 'latin-ext'])('declara el subconjunto %s y su archivo existe', (subset) => {
    const file = `assets/fonts/inter-${subset}-wght-normal.woff2`
    expect(css).toContain(`~/${file}`)
    expect(existsSync(resolve(root, file))).toBe(true)
  })

  it('el service worker precachea las fuentes para uso sin conexión', () => {
    expect(readFileSync(resolve(root, 'nuxt.config.ts'), 'utf8')).toMatch(/globPatterns:[^\]]*woff2/)
  })
})
