/**
 * Búsqueda del catálogo: separa lo que escribió la persona en palabras y las
 * ordena por relevancia real (antes "relevancia" era solo "lo más nuevo" y
 * "arepa queso" no encontraba "Arepa de queso" porque se buscaba la frase
 * completa como un solo texto).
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

export interface RankableProduct {
  name: string;
  description?: string | null;
  tags?: readonly string[] | null;
  categoryName?: string | null;
  commerceName?: string | null;
  salesCount?: number | null;
  createdAt?: Date | string | null;
}

/**
 * Puntaje de relevancia: el nombre pesa mucho más que la descripción, y
 * empezar una palabra del nombre con lo escrito pesa más que contenerlo.
 */
export function relevanceScore(
  product: RankableProduct,
  tokens: readonly string[]
): number {
  const name = foldText(product.name);
  const nameWords = name.split(/[^a-z0-9ñ]+/).filter(Boolean);
  const description = foldText(product.description ?? '');
  const category = foldText(product.categoryName ?? '');
  const commerce = foldText(product.commerceName ?? '');
  const tags = (product.tags ?? []).map(foldText);

  let score = 0;
  const phrase = tokens.map(foldText).join(' ');
  if (tokens.length > 1 && name.includes(phrase)) score += 25;
  if (name === phrase) score += 40;

  for (const token of tokens) {
    const t = foldText(token);
    if (nameWords.some((w) => w === t)) score += 30;
    else if (nameWords.some((w) => w.startsWith(t))) score += 24;
    else if (name.includes(t)) score += 18;
    if (tags.some((tag) => tag === t || tag.includes(t))) score += 10;
    if (category.includes(t)) score += 7;
    if (commerce.includes(t)) score += 5;
    if (description.includes(t)) score += 3;
  }
  return score;
}

/** Ordena de más a menos relevante; a igualdad, más vendido y luego más nuevo. */
export function rankByRelevance<T extends RankableProduct>(
  items: readonly T[],
  tokens: readonly string[]
): T[] {
  return items
    .map((item) => ({ item, score: relevanceScore(item, tokens) }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const sales = (b.item.salesCount ?? 0) - (a.item.salesCount ?? 0);
      if (sales !== 0) return sales;
      return (
        new Date(b.item.createdAt ?? 0).getTime() -
        new Date(a.item.createdAt ?? 0).getTime()
      );
    })
    .map((x) => x.item);
}
