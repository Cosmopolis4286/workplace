// Ventas de mostrador: cálculo, formato y lectura de las ventas que esperan señal.
import type { OutboxItem, RejectedItem } from './offlineCache'

export type SalePayment = 'CASH' | 'PAGO_MOVIL' | 'TRANSFER' | 'ZELLE' | 'OTHER'
export type SaleCurrency = 'USD' | 'VES'

export const PAYMENT_OPTIONS: { value: SalePayment; label: string }[] = [
  { value: 'CASH', label: 'Efectivo' },
  { value: 'PAGO_MOVIL', label: 'Pago Móvil' },
  { value: 'TRANSFER', label: 'Transferencia' },
  { value: 'ZELLE', label: 'Zelle' },
  { value: 'OTHER', label: 'Otro' },
]

export function paymentLabel(value: string): string {
  return PAYMENT_OPTIONS.find(o => o.value === value)?.label ?? value
}

export interface SaleLine {
  name: string
  quantity: number
  unitPrice: number
  /** Producto del catálogo: la venta descuenta su inventario. */
  productId?: string
}

/** Total en centavos enteros: evita 0.1 × 3 = 0.30000000000000004. */
export function saleTotal(lines: SaleLine[]): number {
  const cents = lines.reduce((acc, l) => acc + Math.round(l.quantity * Math.round(l.unitPrice * 100)), 0)
  return cents / 100
}

/** Acepta «1,5» o «1.5». Devuelve null si no es un número válido (≥ 0). */
export function parseDecimal(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null
  const text = String(raw).trim().replace(',', '.')
  if (!text || !/^\d+(\.\d+)?$/.test(text)) return null
  return Number(text)
}

export function formatSaleMoney(amount: number, currency: string): string {
  const n = amount.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return currency === 'VES' ? `Bs ${n}` : `$${n}`
}

export function newClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // Respaldo para navegadores viejos: UUID v4 con Math.random (basta para idempotencia local).
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16)
    return (c === 'x' ? r : (r % 4) + 8).toString(16)
  })
}

export interface PendingSale {
  clientId: string
  soldAt: string
  total: number
  currency: string
  paymentMethod: string
  lines: number
}

export interface RejectedSale extends PendingSale {
  id: string
  reason: string
}

function toPendingSale(i: OutboxItem): PendingSale {
  const b = (i.body ?? {}) as Record<string, any>
  const items: SaleLine[] = Array.isArray(b.items) ? b.items : []
  return {
    clientId: String(b.clientId ?? i.id),
    soldAt: String(b.soldAt ?? i.createdAt),
    total: saleTotal(items),
    currency: String(b.currency ?? 'USD'),
    paymentMethod: String(b.paymentMethod ?? 'OTHER'),
    lines: items.length,
  }
}

/** Ventas que el servidor rechazó al reenviarlas, con el motivo. */
export function rejectedSales(rejected: RejectedItem[], userId: string | undefined): RejectedSale[] {
  if (!userId) return []
  return rejected
    .filter(i => i.userId === userId && i.method === 'POST' && i.url === '/counter-sales')
    .map(i => ({ ...toPendingSale(i), id: i.id, reason: i.reason }))
}

/** Ventas guardadas en este teléfono que todavía no llegaron al servidor. */
export function pendingSales(outbox: OutboxItem[], userId: string | undefined): PendingSale[] {
  if (!userId) return []
  return outbox
    .filter(i => i.userId === userId && i.method === 'POST' && i.url === '/counter-sales')
    .map(toPendingSale)
}
