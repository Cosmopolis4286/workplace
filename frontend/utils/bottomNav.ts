/**
 * Barra de navegación inferior (móvil): qué destinos muestra y cuál está activo.
 *
 * Lógica pura. Los destinos salen del mismo árbol de /navigation que usa el
 * sidebar (el backend ya filtra por permiso, módulo y capacidad), así que la
 * barra nunca ofrece una pantalla que el menú no ofrezca.
 */
import { findActiveTo } from './sidebarNav'

export type BottomNavIcon = 'home' | 'search' | 'orders' | 'profile' | 'menu'

export interface BottomNavItem {
  id: string
  label: string
  icon: BottomNavIcon
  /** Ruta a la que lleva; `null` abre el menú lateral completo. */
  to: string | null
}

/** Destinos que existen para cualquier cuenta con sesión, sin pasar por /navigation. */
const ALWAYS = new Set(['/search', '/profile'])

/**
 * @param role       rol de la cuenta (los compradores usan /my-orders).
 * @param available  rutas del árbol de navegación que esta cuenta puede ver.
 */
export function buildBottomNav(role: string, available: Iterable<string>): BottomNavItem[] {
  const has = new Set<string>([...available, ...ALWAYS])
  const items: BottomNavItem[] = []

  if (has.has('/dashboard')) items.push({ id: 'home', label: 'Inicio', icon: 'home', to: '/dashboard' })
  items.push({ id: 'search', label: 'Descubrir', icon: 'search', to: '/search' })

  const ordersTo = role === 'NORMAL' ? '/my-orders' : '/orders'
  if (has.has(ordersTo)) items.push({ id: 'orders', label: 'Pedidos', icon: 'orders', to: ordersTo })

  items.push({ id: 'profile', label: 'Perfil', icon: 'profile', to: '/profile' })
  items.push({ id: 'menu', label: 'Más', icon: 'menu', to: null })
  return items
}

/** Id del destino activo: el de ruta más específica que contiene la actual. */
export function activeBottomNavId(path: string, items: BottomNavItem[]): string | null {
  const routed = items.filter((i): i is BottomNavItem & { to: string } => i.to !== null)
  const to = findActiveTo(path, routed)
  return routed.find((i) => i.to === to)?.id ?? null
}

/** Rutas donde la barra estorba: pantalla completa del asistente, flujos de pago, etc. */
const HIDDEN_ON: string[] = ['/ai-assistant', '/checkout']

export function bottomNavHiddenOn(path: string): boolean {
  return HIDDEN_ON.some((p) => path === p || path.startsWith(`${p}/`))
}
