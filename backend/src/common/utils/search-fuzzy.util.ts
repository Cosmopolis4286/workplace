import { foldText } from './search-tokens.util';

/**
 * Tolerancia a errores de la búsqueda: sinónimos de uso común y corrección de
 * erratas ("hrina" → "harina") contra las palabras que de verdad existen en el
 * catálogo. Sin extensiones de Postgres: todo se resuelve en memoria.
 */

/**
 * Grupos de palabras que la gente usa indistintamente. Todas en minúsculas y
 * sin acentos; cualquiera del grupo encuentra a las demás.
 */
const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['refresco', 'gaseosa', 'soda'],
  ['cafe', 'cafecito'],
  ['papa', 'patata'],
  ['cambur', 'banano', 'platano'],
  ['aguacate', 'palta'],
  ['frijol', 'caraota', 'poroto'],
  ['maiz', 'choclo', 'elote'],
  ['jugo', 'zumo'],
  ['pollo', 'gallina'],
  ['carne', 'res'],
  ['queso', 'quesito'],
  ['hamburguesa', 'burger'],
  ['perro caliente', 'hotdog'],
  ['torta', 'pastel', 'cake'],
  ['cerveza', 'birra'],
  ['pan', 'pancito'],
  ['detergente', 'jabon liquido'],
  ['servilleta', 'servilletas'],
];

const SYNONYMS = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) {
  for (const word of group) {
    SYNONYMS.set(
      word,
      group.filter((w) => w !== word)
    );
  }
}

/** Otras formas de pedir lo mismo (vacío si no hay sinónimos conocidos). */
export function synonymsOf(token: string): string[] {
  return SYNONYMS.get(foldText(token).trim()) ?? [];
}

/**
 * Distancia de edición (Damerau-Levenshtein con transposición adyacente):
 * "hairna" ↔ "harina" cuesta 1, no 2.
 */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (!la) return lb;
  if (!lb) return la;
  const d: number[][] = Array.from({ length: la + 1 }, (_, i) => [
    i,
    ...new Array<number>(lb).fill(0),
  ]);
  for (let j = 0; j <= lb; j++) d[0][j] = j;
  for (let i = 1; i <= la; i++) {
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[la][lb];
}

/** Errores tolerados según el largo: palabras cortas casi no admiten ninguno. */
function allowedEdits(length: number): number {
  if (length <= 3) return 0;
  if (length <= 6) return 1;
  return 2;
}

/**
 * Palabra del vocabulario más parecida a `token`, o `null` si ya existe tal
 * cual o no hay ninguna lo bastante cerca. `vocabulary` mapea palabra →
 * cuántos productos la usan; a igual distancia gana la más usada.
 */
export function correctToken(
  token: string,
  vocabulary: ReadonlyMap<string, number>
): string | null {
  const t = foldText(token).trim();
  if (!t || vocabulary.has(t)) return null;
  const max = allowedEdits(t.length);
  if (!max) return null;

  let best: string | null = null;
  let bestDistance = max + 1;
  let bestCount = -1;
  for (const [word, count] of vocabulary) {
    if (Math.abs(word.length - t.length) > max) continue;
    // Mismo comienzo: los errores al teclear casi nunca caen en la primera letra.
    if (word[0] !== t[0]) continue;
    const distance = editDistance(t, word);
    if (
      distance < bestDistance ||
      (distance === bestDistance && count > bestCount)
    ) {
      best = word;
      bestDistance = distance;
      bestCount = count;
    }
  }
  return bestDistance <= max ? best : null;
}

/** Palabras (sin acentos, solo letras y números) de un texto, para el vocabulario. */
export function wordsOf(text: string): string[] {
  return foldText(text)
    .split(/[^a-z0-9ñ]+/)
    .filter((w) => w.length >= 3);
}
