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

const ACCENT_OF: Record<string, string[]> = {
  a: ['á'],
  e: ['é'],
  i: ['í'],
  o: ['ó'],
  u: ['ú', 'ü'],
  n: ['ñ'],
};
const MAX_ACCENT_VARIANTS = 24;

/**
 * Formas con y sin acento de una palabra ("diseno" → "diseño", "reparacion" →
 * "reparación"), para buscar en columnas donde Postgres no ignora acentos.
 * Siempre incluye la palabra tal cual y su versión sin acentos; las demás
 * cambian como máximo dos letras (lo habitual en español) y son pocas.
 */
export function accentVariants(token: string): string[] {
  const plain = foldText(token);
  const out = new Set<string>([token, plain]);
  const positions: number[] = [];
  for (let i = 0; i < plain.length; i++)
    if (ACCENT_OF[plain[i]]) positions.push(i);
  const put = (chars: string[]) => {
    if (out.size < MAX_ACCENT_VARIANTS) out.add(chars.join(''));
  };
  for (const i of positions) {
    for (const alt of ACCENT_OF[plain[i]]) {
      const c = plain.split('');
      c[i] = alt;
      put(c);
    }
  }
  for (let a = 0; a < positions.length; a++) {
    for (let b = a + 1; b < positions.length; b++) {
      for (const altA of ACCENT_OF[plain[positions[a]]]) {
        for (const altB of ACCENT_OF[plain[positions[b]]]) {
          const c = plain.split('');
          c[positions[a]] = altA;
          c[positions[b]] = altB;
          put(c);
        }
      }
    }
  }
  return [...out];
}
