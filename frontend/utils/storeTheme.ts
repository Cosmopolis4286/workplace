// Personalización de la tienda pública. El dueño elige una clave de paleta (la
// API valida que sea una de estas) y el front la traduce a colores con buen
// contraste sobre texto blanco. Nunca se usa un color libre.
export const BRAND_COLORS = [
  { key: 'red', label: 'Rojo', main: '#dc2626', dark: '#b91c1c' },
  { key: 'orange', label: 'Naranja', main: '#c2410c', dark: '#9a3412' },
  { key: 'green', label: 'Verde', main: '#15803d', dark: '#166534' },
  { key: 'teal', label: 'Turquesa', main: '#0f766e', dark: '#115e59' },
  { key: 'blue', label: 'Azul', main: '#1d4ed8', dark: '#1e40af' },
  { key: 'indigo', label: 'Índigo', main: '#4338ca', dark: '#3730a3' },
  { key: 'purple', label: 'Morado', main: '#7e22ce', dark: '#6b21a8' },
  { key: 'pink', label: 'Rosa', main: '#be185d', dark: '#9d174d' },
  { key: 'slate', label: 'Negro', main: '#1f2937', dark: '#111827' },
] as const

export type BrandColorKey = (typeof BRAND_COLORS)[number]['key']

export const CATALOG_LAYOUTS = [
  { value: 'grid', label: 'Cuadrícula', hint: 'Varias columnas, ideal para muchos productos.' },
  { value: 'list', label: 'Lista', hint: 'Una fila por producto, con foto pequeña. Rápida de leer.' },
  { value: 'large', label: 'Tarjetas grandes', hint: 'Fotos grandes, para destacar lo visual.' },
] as const

export const CATALOG_GROUPINGS = [
  { value: 'filter', label: 'Con filtros', hint: 'Todos los productos juntos y botones para filtrar por categoría.' },
  { value: 'sections', label: 'Por secciones', hint: 'Cada categoría con su título, una debajo de otra.' },
] as const

export type CatalogLayout = (typeof CATALOG_LAYOUTS)[number]['value']
export type CatalogGrouping = (typeof CATALOG_GROUPINGS)[number]['value']

/** Variables CSS de la marca, o un objeto vacío (aspecto por defecto) si la clave no es válida. */
export function brandStyle(key: string | null | undefined): Record<string, string> {
  const color = BRAND_COLORS.find(c => c.key === key)
  if (!color || color.key === 'red') return {}
  return { '--brand': color.main, '--brand-dark': color.dark }
}

export function normalizeLayout(value: string | null | undefined): CatalogLayout {
  return CATALOG_LAYOUTS.some(l => l.value === value) ? (value as CatalogLayout) : 'grid'
}

export function normalizeGrouping(value: string | null | undefined): CatalogGrouping {
  return CATALOG_GROUPINGS.some(g => g.value === value) ? (value as CatalogGrouping) : 'filter'
}

/** Productos agrupados por categoría, en el orden en que aparece cada una. */
export function groupByCategory<T extends { category?: { name?: string | null } | null }>(
  products: T[],
  fallback = 'Otros',
): { name: string; items: T[] }[] {
  const groups = new Map<string, T[]>()
  for (const p of products) {
    const name = p.category?.name?.trim() || fallback
    const list = groups.get(name)
    if (list) list.push(p)
    else groups.set(name, [p])
  }
  return [...groups].map(([name, items]) => ({ name, items }))
}
