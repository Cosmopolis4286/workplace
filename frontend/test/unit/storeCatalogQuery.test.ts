import { describe, it, expect } from 'vitest'
import { buildStoreCatalogQuery, hasStoreCatalogFilters } from '../../utils/storeCatalogQuery'

describe('buildStoreCatalogQuery', () => {
  it('sin filtros pide solo comercio, límite y página', () => {
    const q = new URLSearchParams(buildStoreCatalogQuery('c1', 1))
    expect(q.get('commerceId')).toBe('c1')
    expect(q.get('limit')).toBe('12')
    expect(q.get('page')).toBe('1')
    expect(q.has('search')).toBe(false)
    expect(q.has('categoryName')).toBe(false)
    expect(q.has('sort')).toBe(false)
  })

  it('incluye texto, categoría y orden cuando existen', () => {
    const q = new URLSearchParams(
      buildStoreCatalogQuery('c1', 3, { search: '  arepa queso ', category: 'Platos', sort: 'price_asc' }),
    )
    expect(q.get('search')).toBe('arepa queso')
    expect(q.get('categoryName')).toBe('Platos')
    expect(q.get('sort')).toBe('price_asc')
    expect(q.get('page')).toBe('3')
  })

  it('codifica caracteres especiales y no deja inyectar parámetros', () => {
    const raw = buildStoreCatalogQuery('c1', 1, { search: 'a&sort=price_desc#x', category: 'Bebidas & Jugos' })
    const q = new URLSearchParams(raw)
    expect(q.get('search')).toBe('a&sort=price_desc#x')
    expect(q.has('sort')).toBe(false)
    expect(q.get('categoryName')).toBe('Bebidas & Jugos')
  })

  it('un texto de solo espacios no cuenta como búsqueda', () => {
    expect(new URLSearchParams(buildStoreCatalogQuery('c1', 1, { search: '   ' })).has('search')).toBe(false)
  })
})

describe('hasStoreCatalogFilters', () => {
  it('detecta filtros activos', () => {
    expect(hasStoreCatalogFilters({})).toBe(false)
    expect(hasStoreCatalogFilters({ search: '  ' })).toBe(false)
    expect(hasStoreCatalogFilters({ search: 'x' })).toBe(true)
    expect(hasStoreCatalogFilters({ category: 'A' })).toBe(true)
    expect(hasStoreCatalogFilters({ sort: 'name' })).toBe(true)
  })
})
