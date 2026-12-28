import { wantedTextFromSearch } from '~/utils/wanted'

/**
 * ¿Hay que avisar que esta búsqueda de productos no dio nada? Solo cuando ya
 * terminó de cargar, no hay resultados, lo único que filtra es el texto (con un
 * precio o un ramo de por medio, vacío no significa que falte el producto) y es
 * un texto que se puede mostrar. Devuelve el texto a enviar o null.
 */
export function unmetSearchToReport(input: {
  term: string
  total: number
  loading: boolean
  filterCount: number
  favoritesOnly: boolean
  alreadySent: ReadonlySet<string>
}): string | null {
  if (input.loading || input.total !== 0 || input.favoritesOnly) return null
  if (input.filterCount > 1) return null
  const text = wantedTextFromSearch(input.term)
  if (!text || text.length > 80) return null
  return input.alreadySent.has(text.toLowerCase()) ? null : text
}
