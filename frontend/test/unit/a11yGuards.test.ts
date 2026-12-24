import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Guardas de accesibilidad: si alguien vuelve a bloquear el zoom o quita las
// reglas globales, estas pruebas fallan en el PR y no en las manos de un usuario.
const read = (rel: string) => readFileSync(resolve(__dirname, '../..', rel), 'utf8')

describe('viewport', () => {
  const app = read('app.vue')
  const viewport = app.match(/name: 'viewport', content: '([^']*)'/)?.[1] ?? ''

  it('existe y conserva las zonas seguras', () => {
    expect(viewport).toContain('width=device-width')
    expect(viewport).toContain('viewport-fit=cover')
  })
  it('no bloquea el zoom del usuario (WCAG 1.4.4)', () => {
    expect(viewport).not.toMatch(/user-scalable\s*=\s*(no|0)/)
    expect(viewport).not.toContain('maximum-scale')
  })
})

describe('reglas globales de main.css', () => {
  const css = read('assets/css/main.css')

  it('campos de 16 px en pantallas táctiles (evita el zoom de iOS al enfocar)', () => {
    expect(css).toMatch(/@media \(pointer: coarse\)[\s\S]*font-size: 16px/)
  })
  it('botones de la plataforma de al menos 44 px en táctil', () => {
    expect(css).toMatch(/\.btn-primary,\s*\.btn-secondary\s*\{\s*min-height: 44px/)
  })
  it('respeta «reducir movimiento» y conserva los indicadores de carga', () => {
    const block = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\n\}/)?.[0] ?? ''
    expect(block).toContain('transition-duration')
    expect(block).toContain(':not(.animate-spin)')
  })
  it('el piso de letra en teléfono no pisa las variantes sm:', () => {
    expect(css).toMatch(/@media \(max-width: 639\.98px\)\s*\{\s*\.text-xs/)
  })
})
