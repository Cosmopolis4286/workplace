import { describe, it, expect } from 'vitest'
import { BRAND_COLORS, brandStyle, groupByCategory, normalizeGrouping, normalizeLayout } from '../../utils/storeTheme'

describe('storeTheme', () => {
  it('el rojo (por defecto) y las claves desconocidas no cambian nada', () => {
    expect(brandStyle('red')).toEqual({})
    expect(brandStyle(null)).toEqual({})
    expect(brandStyle('naranja-neon')).toEqual({})
  })

  it('una clave válida da las variables de la marca', () => {
    expect(brandStyle('blue')).toEqual({ '--brand': '#1d4ed8', '--brand-dark': '#1e40af' })
  })

  it('todos los colores se leen sobre texto blanco (contraste ≥ 4.5)', () => {
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    for (const c of BRAND_COLORS) {
      expect(1.05 / (lum(c.main) + 0.05), c.key).toBeGreaterThanOrEqual(4.5)
      expect(1.05 / (lum(c.dark) + 0.05), c.key).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('estilo y agrupación inválidos vuelven al valor por defecto', () => {
    expect(normalizeLayout('list')).toBe('list')
    expect(normalizeLayout('raro')).toBe('grid')
    expect(normalizeLayout(null)).toBe('grid')
    expect(normalizeGrouping('sections')).toBe('sections')
    expect(normalizeGrouping(undefined)).toBe('filter')
  })

  it('agrupa por categoría en orden de aparición, con "Otros" para los sin categoría', () => {
    const groups = groupByCategory([
      { id: 1, category: { name: 'Bebidas' } },
      { id: 2, category: { name: 'Comida' } },
      { id: 3, category: { name: 'Bebidas' } },
      { id: 4, category: null },
    ])
    expect(groups.map(g => g.name)).toEqual(['Bebidas', 'Comida', 'Otros'])
    expect(groups[0].items.map(p => p.id)).toEqual([1, 3])
  })
})
