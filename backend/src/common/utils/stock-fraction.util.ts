// El stock de un producto es entero (`stock`) más la parte ya vendida de la
// unidad en curso (`stockFraction`, 0 ≤ x < 1): lo disponible de verdad es
// stock − stockFraction. Estas funciones convierten entre esa forma y la
// cantidad que entiende la gente (12,5 kg).

export interface SplitStock {
  stock: number;
  stockFraction: number;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** 12,5 → { stock: 13, stockFraction: 0,5 }; 12 → { 12, 0 }; 0,25 → { 1, 0,75 }. */
export function splitStock(amount: number): SplitStock {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new RangeError('El stock no puede ser negativo');
  }
  const stock = Math.ceil(round3(amount));
  return { stock, stockFraction: round3(stock - amount) };
}

/** Cantidad realmente disponible; nunca negativa. */
export function stockAvailable(
  stock: number,
  stockFraction: number | string | { toString(): string } | null | undefined
): number {
  return Math.max(0, round3(stock - Number(stockFraction ?? 0)));
}

/** Unidades de medida: admiten decimales (12,5 kg). Todo lo demás (unidad, paquete, caja...) se cuenta en enteros. */
const MEASURE_UNITS = new Set([
  'kg',
  'kilo',
  'kilos',
  'kilogramo',
  'kilogramos',
  'g',
  'gr',
  'gramo',
  'gramos',
  'lb',
  'libra',
  'libras',
  'l',
  'lt',
  'litro',
  'litros',
  'ml',
  'mililitro',
  'mililitros',
  'm',
  'metro',
  'metros',
  'cm',
]);

/** Se cuenta en enteros: «unidad», «paquete», «caja»... Solo las medidas admiten decimales. */
export function isWholeUnit(unit: string | null | undefined): boolean {
  const u = (unit ?? 'unidad').trim().toLowerCase();
  return !MEASURE_UNITS.has(u);
}
