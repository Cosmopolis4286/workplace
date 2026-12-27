const DAY = 24 * 60 * 60 * 1000;

/** Un hábito de compra necesita al menos dos pedidos terminados en la misma tienda. */
export const MIN_ORDERS_FOR_HABIT = 2;
/** Menos de esto no es un ritmo (compras seguidas); más de esto ya no es un hábito. */
export const MIN_CADENCE_DAYS = 3;
export const MAX_CADENCE_DAYS = 45;
/** Pasado este plazo desde el momento esperado, el aviso ya no tiene sentido. */
export const REMIND_WINDOW_DAYS = 7;
/** Entre dos recordatorios a la misma persona (de cualquier tienda). */
export const MIN_DAYS_BETWEEN_REMINDERS = 3;

export interface HabitOrder {
  id: string;
  createdAt: Date;
  status: string;
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * ¿Toca recordarle a esta persona que repita su pedido en una tienda?
 * `orders` son todos sus pedidos recientes en ESA tienda. Devuelve el pedido a
 * repetir (el último terminado) y cuántos días lleva sin pedir, o null.
 *
 * - Ritmo = mediana de los días entre pedidos terminados, acotada a 3–45 días.
 * - Toca desde que se cumple el ritmo hasta 7 días después.
 * - Si hay un pedido más nuevo en curso o terminado, ya volvió a pedir: no toca.
 */
export function dueReorder(
  orders: HabitOrder[],
  now: Date
): { orderId: string; daysSince: number } | null {
  const closed = orders
    .filter((o) => o.status === 'CLOSED')
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  if (closed.length < MIN_ORDERS_FOR_HABIT) return null;
  const last = closed[closed.length - 1];
  const newer = orders.some(
    (o) =>
      o.createdAt.getTime() > last.createdAt.getTime() &&
      o.status !== 'CANCELLED'
  );
  if (newer) return null;

  const gaps = closed
    .slice(1)
    .map(
      (o, i) => (o.createdAt.getTime() - closed[i].createdAt.getTime()) / DAY
    );
  const cadence = Math.min(
    MAX_CADENCE_DAYS,
    Math.max(MIN_CADENCE_DAYS, median(gaps))
  );
  const elapsed = (now.getTime() - last.createdAt.getTime()) / DAY;
  if (elapsed < cadence || elapsed > cadence + REMIND_WINDOW_DAYS) return null;
  return { orderId: last.id, daysSince: Math.floor(elapsed) };
}
