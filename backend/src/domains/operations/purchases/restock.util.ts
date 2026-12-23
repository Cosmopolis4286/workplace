/**
 * Cantidad sugerida para reponer un producto: llevarlo al doble de su mínimo
 * (sin pasar de su máximo), nunca menos de 1. Es una sugerencia: el comercio
 * la ajusta antes de registrar la compra.
 */
export function suggestRestockQty(p: {
  stock: number;
  minStock: number;
  maxStock: number;
}): number {
  const min = Math.max(0, p.minStock);
  const target = p.maxStock > 0 ? Math.min(min * 2, p.maxStock) : min * 2;
  // Entero: las compras se registran en unidades enteras aunque el stock sea 12,5 kg.
  return Math.max(1, Math.ceil(target - Math.max(0, p.stock)));
}

/** Hay que reponer: tiene mínimo definido y el stock llegó a él. */
export function needsRestock(p: { stock: number; minStock: number }): boolean {
  return p.minStock > 0 && p.stock <= p.minStock;
}
