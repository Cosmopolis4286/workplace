import { describe, it, expect } from 'vitest'
import { matchesRoute } from '../../utils/routeMatch'

describe('matchesRoute', () => {
  it('casa la ruta exacta y sus subrutas', () => {
    expect(matchesRoute('/billing', '/billing')).toBe(true)
    expect(matchesRoute('/billing/detalle', '/billing')).toBe(true)
  })

  it('no confunde rutas que solo comparten prefijo', () => {
    expect(matchesRoute('/billing-admin', '/billing')).toBe(false)
    expect(matchesRoute('/orders-history', '/orders')).toBe(false)
    expect(matchesRoute('/my-plan-x', '/my-plan')).toBe(false)
  })

  it('la raíz solo casa consigo misma', () => {
    expect(matchesRoute('/', '/')).toBe(true)
    expect(matchesRoute('/billing', '/')).toBe(false)
  })
})
