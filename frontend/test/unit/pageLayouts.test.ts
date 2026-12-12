import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

// Una página que monta su propio <NuxtLayout> debe desactivar el layout que
// app.vue le aplica; si no, se anidan dos layouts (el panel dentro del panel).
function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    return statSync(full).isDirectory() ? pages(full) : full.endsWith('.vue') ? [full] : []
  })
}

describe('layouts de página', () => {
  const root = join(__dirname, '../../pages')
  const own = pages(root).filter((file) => /<NuxtLayout[\s>]/.test(readFileSync(file, 'utf8')))

  it('encuentra al menos una página con layout propio (la tienda pública)', () => {
    expect(own.map((f) => relative(root, f))).toContain(join('(public)', 'loja', '[slug]', 'index.vue'))
  })

  it.each(own.map((f) => [relative(root, f), f]))('%s declara layout: false', (_name, file) => {
    expect(readFileSync(file as string, 'utf8')).toMatch(/definePageMeta\(\s*\{[^}]*layout:\s*false/)
  })
})
