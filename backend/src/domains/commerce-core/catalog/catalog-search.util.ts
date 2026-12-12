/**
 * Búsqueda del catálogo: separa lo que escribió la persona en palabras y las
 * ordena por relevancia real (antes "relevancia" era solo "lo más nuevo" y
 * "arepa queso" no encontraba "Arepa de queso" porque se buscaba la frase
 * completa como un solo texto).
 */

import {
  foldText,
  searchTokens,
} from '../../../common/utils/search-tokens.util';

export { foldText, searchTokens };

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

export interface StoreAwareItem {
  commerceId?: string | null;
  /** true/false según el horario; null/undefined = no se sabe. */
  openNow?: boolean | null;
}

/**
 * Orden final de una búsqueda con texto, sobre una lista ya ordenada por
 * relevancia (como hacen iFood o Uber Eats):
 *  1. Los comercios cerrados van después de los abiertos (o sin horario),
 *     conservando el orden de relevancia dentro de cada grupo.
 *  2. Ningún comercio ocupa más de `maxPerStore` lugares en una misma página:
 *     el resto se aplaza a páginas siguientes (no se descarta), así 5 tiendas
 *     que venden "Coca-Cola 2L" aparecen mezcladas y no una tras otra.
 * El orden es determinista, así que la paginación sobre la lista completa es
 * estable entre páginas.
 */
export function orderForSearch<T extends StoreAwareItem>(
  ranked: readonly T[],
  pageSize: number,
  maxPerStore = 3
): T[] {
  const open = ranked.filter((p) => p.openNow !== false);
  const closed = ranked.filter((p) => p.openNow === false);
  return [
    ...diversifyByStore(open, pageSize, maxPerStore),
    ...diversifyByStore(closed, pageSize, maxPerStore),
  ];
}

export function diversifyByStore<T extends StoreAwareItem>(
  items: readonly T[],
  pageSize: number,
  maxPerStore: number
): T[] {
  if (pageSize <= 0 || maxPerStore <= 0) return [...items];
  const result: T[] = [];
  let remaining = [...items];

  while (remaining.length) {
    const window: T[] = [];
    const skipped: T[] = [];
    const perStore = new Map<string, number>();
    let i = 0;
    while (i < remaining.length && window.length < pageSize) {
      const item = remaining[i++];
      const key = item.commerceId ?? '';
      const used = perStore.get(key) ?? 0;
      if (!key || used < maxPerStore) {
        window.push(item);
        if (key) perStore.set(key, used + 1);
      } else {
        skipped.push(item);
      }
    }
    // Si no hay más comercios para mezclar, el tope es "blando": se completa
    // la página con lo aplazado en vez de dejarla corta y desalinear las demás.
    while (window.length < pageSize && skipped.length) {
      window.push(skipped.shift() as T);
    }
    result.push(...window);
    remaining = [...skipped, ...remaining.slice(i)];
  }
  return result;
}
