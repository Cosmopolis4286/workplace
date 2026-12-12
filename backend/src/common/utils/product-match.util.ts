import { foldText } from './search-tokens.util';
import { canonicalGtin } from './gtin.util';

/**
 * ¿Es "el mismo producto" en dos tiendas? Solo para productos de mercado
 * (envasados / de góndola): "Harina PAN 1 kg" en tres tiendas es comparable.
 * La comida preparada NO se agrupa (una "pizza margarita" cambia de un local a
 * otro) ni los combos. Dos productos coinciden si tienen el mismo nombre,
 * marca y unidad, ignorando mayúsculas, acentos, signos y espacios de más.
 */
export interface MatchableProduct {
  name: string;
  brand?: string | null;
  gtin?: string | null;
  unit?: string | null;
  preparationTime?: number | null;
  isBundle?: boolean | null;
}

const MIN_NAME_LENGTH = 3;

const normalize = (value: string | null | undefined): string =>
  foldText(value ?? '')
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim();

export function isComparableProduct(p: MatchableProduct): boolean {
  if (p.isBundle) return false;
  if (p.preparationTime !== null && p.preparationTime !== undefined)
    return false;
  return normalize(p.name).length >= MIN_NAME_LENGTH;
}

/** Clave de coincidencia, o null si el producto no se compara. */
export function productMatchKey(p: MatchableProduct): string | null {
  if (!isComparableProduct(p)) return null;
  // Con código de barras la coincidencia es exacta, sin importar cómo cada
  // tienda nombró el producto.
  const gtin = canonicalGtin(p.gtin);
  if (gtin) return `gtin:${gtin}`;
  return [
    normalize(p.name),
    normalize(p.brand),
    normalize(p.unit) || 'unidad',
  ].join('|');
}
