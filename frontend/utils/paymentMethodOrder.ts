/**
 * Orden en que se ofrecen los medios de pago al comprador. En Venezuela el Pago
 * Móvil es el medio dominante, así que va primero; el efectivo, al final. Es
 * estable: dentro de un mismo método se respeta el orden original.
 */
const PRIORITY: Record<string, number> = {
  PAGO_MOVIL: 0,
  BANK_TRANSFER: 1,
  ZELLE: 2,
  CASH: 3,
}

export function sortByPaymentPriority<T extends { method: string }>(accounts: readonly T[]): T[] {
  return accounts
    .map((acc, index) => ({ acc, index }))
    .sort((a, b) => {
      const pa = PRIORITY[a.acc.method] ?? 99
      const pb = PRIORITY[b.acc.method] ?? 99
      return pa - pb || a.index - b.index
    })
    .map(({ acc }) => acc)
}
