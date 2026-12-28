import { describe, it, expect } from 'vitest'
import { isPublicRoute } from '@/utils/publicRoutes'

describe('isPublicRoute', () => {
  it('allows exact-match static public routes', () => {
    expect(isPublicRoute('/')).toBe(true)
    expect(isPublicRoute('/login')).toBe(true)
    expect(isPublicRoute('/pricing')).toBe(true)
  })

  it('allows the search page for guests (read-only)', () => {
    expect(isPublicRoute('/s')).toBe(true)
    expect(isPublicRoute('/search')).toBe(true) // enlaces viejos, antes del redirect
    expect(isPublicRoute('/settings')).toBe(false)
  })

  it('allows the food network directory for guests', () => {
    expect(isPublicRoute('/comida')).toBe(true)
  })

  it('allows public profile pages by prefix', () => {
    expect(isPublicRoute('/p/juanperez')).toBe(true)
  })

  it('allows public commerce store pages by prefix', () => {
    expect(isPublicRoute('/loja/mi-tienda')).toBe(true)
  })

  it('allows the public quote link so the client can answer without an account', () => {
    expect(isPublicRoute('/presupuesto/abc123')).toBe(true)
    expect(isPublicRoute('/presupuestos')).toBe(false)
  })

  it('allows reserving in a lot without an account, but not the lots dashboard', () => {
    expect(isPublicRoute('/lote/abc')).toBe(true)
    expect(isPublicRoute('/reserva/tok')).toBe(true)
    expect(isPublicRoute('/lotes')).toBe(false)
  })

  it('allows public professional pages by prefix', () => {
    expect(isPublicRoute('/pro/juan-perez')).toBe(true)
  })

  it('rejects known protected routes', () => {
    expect(isPublicRoute('/dashboard')).toBe(false)
    expect(isPublicRoute('/orders')).toBe(false)
    expect(isPublicRoute('/settings')).toBe(false)
  })

  it('does not match unrelated routes that merely start with a similar prefix', () => {
    expect(isPublicRoute('/products')).toBe(false)
  })
})
