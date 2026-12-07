/**
 * Utilidades de búsqueda por palabras, compartidas por catálogo, servicios y
 * empleos: separan lo que escribió la persona en palabras para que "arepa
 * queso" encuentre "Arepa de queso" (antes se buscaba la frase completa).
 */

/** Minúsculas y sin acentos, para comparar "café" con "cafe". */
export function foldText(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const MAX_TOKENS = 6;

/** Palabras de la búsqueda (sin repetir, máximo 6), tal como se escribieron. */
export function searchTokens(search: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of search.split(/\s+/)) {
    const token = raw.trim();
    if (!token) continue;
    const key = foldText(token);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(token);
    if (out.length >= MAX_TOKENS) break;
  }
  return out;
}
