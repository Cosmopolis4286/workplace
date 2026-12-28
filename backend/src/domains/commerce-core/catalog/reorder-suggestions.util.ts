// «Volver a pedir» de Descubrir: de los pedidos anteriores del comprador se
// arma una tarjeta por tienda (el último pedido que no se canceló) y se marca
// como «de siempre» la tienda a la que ya le pidió varias veces.

export interface PastOrderRow {
  id: string;
  commerceId: string;
  createdAt: Date;
  status: string;
  items: { productName: string; quantity: number }[];
}

export interface ReorderSuggestion {
  orderId: string;
  commerceId: string;
  lastOrderedAt: Date;
  ordersCount: number;
  /** Tienda a la que ya se le pidió al menos {@link FAVORITE_MIN_ORDERS} veces. */
  favorite: boolean;
  /** Hasta 3 nombres del último pedido; `moreItems` cuenta el resto. */
  itemNames: string[];
  moreItems: number;
}

export const FAVORITE_MIN_ORDERS = 2;
const PREVIEW_ITEMS = 3;

/**
 * `orders` llega de más nuevo a más viejo. Los cancelados no cuentan: no se
 * recibió nada, así que ni son «el último pedido» ni hacen a una tienda favorita.
 * Orden del resultado: favoritas primero y, a igualdad, la más reciente.
 */
export function buildReorderSuggestions(
  orders: PastOrderRow[],
  limit = 6
): ReorderSuggestion[] {
  const byCommerce = new Map<string, ReorderSuggestion>();
  for (const o of orders) {
    if (o.status === 'CANCELLED' || !o.items.length) continue;
    const found = byCommerce.get(o.commerceId);
    if (found) {
      found.ordersCount += 1;
      found.favorite = found.ordersCount >= FAVORITE_MIN_ORDERS;
      continue;
    }
    byCommerce.set(o.commerceId, {
      orderId: o.id,
      commerceId: o.commerceId,
      lastOrderedAt: o.createdAt,
      ordersCount: 1,
      favorite: false,
      itemNames: o.items.slice(0, PREVIEW_ITEMS).map((i) => i.productName),
      moreItems: Math.max(0, o.items.length - PREVIEW_ITEMS),
    });
  }
  return [...byCommerce.values()]
    .sort(
      (a, b) =>
        Number(b.favorite) - Number(a.favorite) ||
        b.lastOrderedAt.getTime() - a.lastOrderedAt.getTime()
    )
    .slice(0, Math.max(1, limit));
}
