import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../..')

describe('carga de JavaScript', () => {
  const plugin = readFileSync(resolve(root, 'plugins/sentry.client.ts'), 'utf8')

  it('el plugin de Sentry no bloquea el montaje de la app (sin await de los import)', () => {
    // El plugin en sí no es async: la descarga ocurre en segundo plano.
    expect(plugin).toMatch(/defineNuxtPlugin\(\(nuxtApp\) =>/)
    expect(plugin).not.toMatch(/defineNuxtPlugin\(async/)
    expect(plugin).toMatch(/requestIdleCallback/)
  })

  it('guarda los errores ocurridos mientras Sentry carga y los envía al iniciar', () => {
    expect(plugin).toMatch(/vue:error/)
    expect(plugin).toMatch(/captureException/)
  })

  it('Nuxt no hace prefetch de todos los fragmentos de las pantallas', () => {
    expect(readFileSync(resolve(root, 'nuxt.config.ts'), 'utf8')).toMatch(/manifest\[key\]\.prefetch = false/)
  })
})
