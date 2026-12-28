import { describe, it, expect } from 'vitest'
import { unmetSearchToReport } from '../../utils/unmetSearch'

const base = { term: 'repuesto de lavadora', total: 0, loading: false, filterCount: 1, favoritesOnly: false, alreadySent: new Set<string>() }

describe('unmetSearchToReport', () => {
  it('reporta una búsqueda sin resultados cuyo único filtro es el texto', () => {
    expect(unmetSearchToReport(base)).toBe('repuesto de lavadora')
  })
  it('limpia espacios', () => {
    expect(unmetSearchToReport({ ...base, term: '  cilindro   de gas ' })).toBe('cilindro de gas')
  })
  it('no reporta mientras carga, con resultados ni en favoritos', () => {
    expect(unmetSearchToReport({ ...base, loading: true })).toBeNull()
    expect(unmetSearchToReport({ ...base, total: 3 })).toBeNull()
    expect(unmetSearchToReport({ ...base, favoritesOnly: true })).toBeNull()
  })
  it('no reporta si hay otros filtros además del texto', () => {
    expect(unmetSearchToReport({ ...base, filterCount: 2 })).toBeNull()
  })
  it('no reporta textos cortos o demasiado largos', () => {
    expect(unmetSearchToReport({ ...base, term: 'ab' })).toBeNull()
    expect(unmetSearchToReport({ ...base, term: 'a'.repeat(100) })).toBeNull()
  })
  it('no repite una búsqueda ya enviada en esta visita', () => {
    expect(unmetSearchToReport({ ...base, alreadySent: new Set(['repuesto de lavadora']) })).toBeNull()
    expect(unmetSearchToReport({ ...base, term: 'Repuesto de Lavadora', alreadySent: new Set(['repuesto de lavadora']) })).toBeNull()
  })
})
