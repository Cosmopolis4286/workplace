export interface ReorderOrderItem {
  productId: string;
  productName: string;
  unitPrice: number | string | { toString(): string };
  quantity: number;
}

export interface ReorderProduct {
  id: string;
  price: number | string | { toString(): string };
}

export interface ReorderPlan<P extends ReorderProduct> {
  /** Lo que se puede volver a pedir, con el producto tal como está hoy. */
  items: { product: P; quantity: number }[];
  /** Nombres de lo que ya no se vende (agotado, oculto o de una tienda cerrada). */
  unavailable: string[];
  /** Lo que sigue disponible pero cambió de precio desde el pedido anterior. */
  priceChanges: { name: string; was: number; now: number }[];
}

const money = (v: ReorderOrderItem['unitPrice']) =>
  Math.round(Number(v.toString()) * 100) / 100;

/**
 * Arma el «pedir de nuevo» de un pedido anterior: cruza lo que se pidió con el
 * catálogo de hoy. Nunca usa el precio viejo (el comprador ve el actual) y
 * avisa de lo que ya no está en vez de ocultarlo.
 */
export function planReorder<P extends ReorderProduct>(
  orderItems: ReorderOrderItem[],
  currentProducts: P[]
): ReorderPlan<P> {
  const byId = new Map(currentProducts.map((p) => [p.id, p]));
  const plan: ReorderPlan<P> = { items: [], unavailable: [], priceChanges: [] };
  const seen = new Set<string>();
  for (const item of orderItems) {
    if (seen.has(item.productId)) continue;
    seen.add(item.productId);
    // Si el mismo producto aparece en varias líneas, se suman.
    const quantity = Math.min(
      99,
      orderItems
        .filter((i) => i.productId === item.productId)
        .reduce((sum, i) => sum + i.quantity, 0)
    );
    const product = byId.get(item.productId);
    if (!product) {
      plan.unavailable.push(item.productName);
      continue;
    }
    plan.items.push({ product, quantity });
    const was = money(item.unitPrice);
    const now = money(product.price);
    if (was !== now)
      plan.priceChanges.push({ name: item.productName, was, now });
  }
  return plan;
}
