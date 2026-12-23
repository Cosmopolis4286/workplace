/**
 * Lógica pura del sidebar (sin Vue): qué ítem está activo y cómo se filtra el
 * menú al buscar. Va aparte para poder probarla sin montar componentes.
 */

export interface SidebarItem {
  id: string
  to: string
  label: string
  icon: string
}

export interface SidebarSection<T extends SidebarItem = SidebarItem> {
  id: string
  label: string | null
  icon?: string
  group?: string
  items: T[]
}

/** Minúsculas y sin tildes: "Facturación" coincide con "facturacion". */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

/** ¿La ruta actual cuelga de `to`? (`/users/123` cuelga de `/users`, `/reports-admin` no de `/reports`). */
export function isUnder(path: string, to: string): boolean {
  if (path === to) return true
  return path.startsWith(to.endsWith('/') ? to : `${to}/`)
}

/**
 * Ítem activo: el de ruta más específica que contiene la ruta actual. Así
 * `/users/123` enciende "Usuarios" y no se prenden dos ítems a la vez cuando
 * una ruta es prefijo de otra.
 */
export function findActiveTo(path: string, items: { to: string }[]): string | null {
  let best: string | null = null
  for (const item of items) {
    if (isUnder(path, item.to) && (best === null || item.to.length > best.length)) best = item.to
  }
  return best
}

export interface SearchHit<T extends SidebarItem = SidebarItem> {
  item: T
  sectionId: string
  sectionLabel: string | null
}

/**
 * Ítems cuyo nombre contiene todas las palabras de la búsqueda. Los que
 * empiezan por lo escrito salen primero; el resto conserva el orden del menú.
 */
export function searchNavItems<T extends SidebarItem>(
  sections: SidebarSection<T>[],
  query: string,
): SearchHit<T>[] {
  const words = normalizeText(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const hits: (SearchHit<T> & { rank: number })[] = []
  for (const section of sections) {
    for (const item of section.items) {
      const label = normalizeText(item.label)
      const haystack = `${label} ${normalizeText(section.label ?? '')}`
      if (!words.every((w) => haystack.includes(w))) continue
      const rank = label.startsWith(words[0]) ? 0 : words.every((w) => label.includes(w)) ? 1 : 2
      hits.push({ item, sectionId: section.id, sectionLabel: section.label, rank })
    }
  }
  return hits
    .map((h, index) => ({ h, index }))
    .sort((a, b) => a.h.rank - b.h.rank || a.index - b.index)
    .map(({ h: { rank: _rank, ...hit } }) => hit)
}
