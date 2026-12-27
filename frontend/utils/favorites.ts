/** Tope por persona (igual que en el servidor). */
export const MAX_FAVORITES = 200

/** Lee la lista guardada en el navegador; cualquier cosa rara se ignora. */
export function parseStoredFavorites(raw: string | null): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return [...new Set(parsed.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 64))]
      .slice(0, MAX_FAVORITES)
  } catch {
    return []
  }
}

/** Agrega o quita un id: el nuevo va primero (más reciente arriba). */
export function toggleFavoriteId(ids: readonly string[], id: string): { ids: string[]; added: boolean } {
  return ids.includes(id)
    ? { ids: ids.filter(x => x !== id), added: false }
    : { ids: [id, ...ids].slice(0, MAX_FAVORITES), added: true }
}
