// «Para que tu tienda venda»: qué falta y a dónde ir a completarlo. Aparte del
// componente para poder probarlo. Todos los datos del negocio viven en
// Configuración → Mi negocio, así que el enlace lleva directo a esa pestaña
// (antes caía en «Cuenta y avisos», donde no está nada de esto).

export const BUSINESS_SETTINGS_LINK = '/settings?seccion=negocio'

export interface ChecklistInput {
  slug?: string | null
  description?: string | null
  address?: string | null
  phone?: string | null
  latitude?: number | null
  longitude?: number | null
  isPublic?: boolean | null
  productCount: number
}

export interface ChecklistItem {
  key: 'slug' | 'description' | 'contact' | 'map' | 'visible' | 'product'
  label: string
  done: boolean
  // Enlace donde se completa; `action: 'publish'` se resuelve en la misma página.
  to?: string
  action?: 'publish'
}

export function buildChecklist(c: ChecklistInput): ChecklistItem[] {
  return [
    { key: 'slug', label: 'Dirección web de la tienda', done: !!c.slug, to: BUSINESS_SETTINGS_LINK },
    { key: 'description', label: 'Descripción del negocio', done: !!c.description?.trim(), to: BUSINESS_SETTINGS_LINK },
    { key: 'contact', label: 'Dirección y teléfono', done: !!c.address?.trim() && !!c.phone?.trim(), to: BUSINESS_SETTINGS_LINK },
    { key: 'map', label: 'Ubicación en el mapa', done: c.latitude != null && c.longitude != null, to: BUSINESS_SETTINGS_LINK },
    { key: 'visible', label: 'Tienda visible al público', done: c.isPublic !== false, action: 'publish' },
    { key: 'product', label: 'Primer producto', done: c.productCount > 0, to: '/menu' },
  ]
}

/** El primer pendiente, en el orden en que conviene resolverlos. */
export function nextStep(items: ChecklistItem[]): ChecklistItem | null {
  return items.find((i) => !i.done) ?? null
}

export function progressPct(items: ChecklistItem[]): number {
  if (items.length === 0) return 0
  return Math.round((items.filter((i) => i.done).length / items.length) * 100)
}
