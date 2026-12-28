import { describe, expect, it } from 'vitest'
import { activeBottomNavId, bottomNavHiddenOn, buildBottomNav } from '../../utils/bottomNav'

const ids = (items: ReturnType<typeof buildBottomNav>) => items.map((i) => i.id)

describe('buildBottomNav', () => {
  it('un comprador ve Descubrir, Pedidos (sus compras), Perfil y Más', () => {
    const items = buildBottomNav('NORMAL', ['/my-orders'])
    expect(ids(items)).toEqual(['search', 'orders', 'profile', 'menu'])
    expect(items.find((i) => i.id === 'orders')?.to).toBe('/my-orders')
  })

  it('un comercio con dashboard y pedidos ve los cinco', () => {
    const items = buildBottomNav('PROFESIONAL', ['/dashboard', '/orders'])
    expect(ids(items)).toEqual(['home', 'search', 'orders', 'profile', 'menu'])
    expect(items.find((i) => i.id === 'orders')?.to).toBe('/orders')
  })

  it('no ofrece lo que el menú no ofrece', () => {
    expect(ids(buildBottomNav('PROFESIONAL', []))).toEqual(['search', 'profile', 'menu'])
    // /orders no es de compradores aunque aparezca por error en el árbol
    expect(ids(buildBottomNav('NORMAL', ['/orders']))).toEqual(['search', 'profile', 'menu'])
  })

  it('«Más» abre el menú y nunca excede 5 destinos', () => {
    const items = buildBottomNav('ADMIN', ['/dashboard', '/orders', '/my-orders', '/x'])
    expect(items.at(-1)).toMatchObject({ id: 'menu', to: null })
    expect(items.length).toBeLessThanOrEqual(5)
  })
})

describe('activeBottomNavId', () => {
  const items = buildBottomNav('PROFESIONAL', ['/dashboard', '/orders'])
  it('marca el destino que contiene la ruta', () => {
    expect(activeBottomNavId('/orders/123', items)).toBe('orders')
    expect(activeBottomNavId('/dashboard', items)).toBe('home')
    expect(activeBottomNavId('/search', items)).toBe('search')
  })
  it('en una ruta sin destino no marca ninguno (ni «Más»)', () => {
    expect(activeBottomNavId('/inventory', items)).toBeNull()
  })
  it('no confunde prefijos parecidos', () => {
    expect(activeBottomNavId('/orders-history', items)).toBeNull()
  })
})

describe('bottomNavHiddenOn', () => {
  it('se oculta en el asistente y en el checkout', () => {
    expect(bottomNavHiddenOn('/ai-assistant')).toBe(true)
    expect(bottomNavHiddenOn('/checkout/pay')).toBe(true)
    expect(bottomNavHiddenOn('/orders')).toBe(false)
    expect(bottomNavHiddenOn('/ai-assistants')).toBe(false)
  })
})
