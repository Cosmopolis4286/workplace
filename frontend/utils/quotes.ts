// Presupuestos con enlace: tipos y textos para compartir.

export type QuoteView = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED'

export interface QuoteItem { name: string; quantity: number; unitPrice: number }

export interface Quote {
  id: string
  token: string
  title: string
  clientName: string | null
  items: QuoteItem[]
  total: number
  currency: string
  note: string | null
  validUntil: string
  status: QuoteView
  respondedAt: string | null
  responderName: string | null
  responseNote: string | null
  createdAt: string
}

export interface PublicQuote {
  title: string
  clientName: string | null
  items: QuoteItem[]
  total: number
  currency: string
  note: string | null
  validUntil: string
  status: QuoteView
  respondedAt: string | null
  from: string
}

export const STATUS_LABEL: Record<QuoteView, string> = {
  PENDING: 'Esperando respuesta',
  ACCEPTED: 'Aceptado',
  REJECTED: 'Rechazado',
  CANCELLED: 'Cancelado',
  EXPIRED: 'Vencido',
}

export function quoteUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, '')}/presupuesto/${token}`
}

const money = (n: number) =>
  '$' + n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Total de líneas (cantidad × precio) sin ruido de punto flotante. */
export function quoteLinesTotal(items: readonly { quantity: number; unitPrice: number }[]): number {
  const cents = items.reduce((acc, i) => acc + Math.round(i.quantity * i.unitPrice * 100), 0)
  return cents / 100
}

/** Mensaje listo para WhatsApp con el enlace del presupuesto. */
export function quoteShareText(opts: { title: string; clientName?: string | null; total: number; validUntil: string; url: string; from?: string | null }): string {
  const first = (opts.clientName ?? '').trim().split(/\s+/)[0]
  const hello = first ? `Hola ${first}, ` : 'Hola, '
  const until = new Date(opts.validUntil).toLocaleDateString('es-VE', { day: 'numeric', month: 'long' })
  const who = opts.from?.trim() ? ` de ${opts.from.trim()}` : ''
  return `${hello}te envío el presupuesto${who} «${opts.title}» por ${money(opts.total)}, válido hasta el ${until}. Puedes verlo y aceptarlo aquí: ${opts.url}`
}

/** Días que quedan (0 = vence hoy); null si ya venció. */
export function daysLeft(validUntil: string, now: number = Date.now()): number | null {
  const ms = new Date(validUntil).getTime() - now
  if (ms < 0) return null
  return Math.floor(ms / 86_400_000)
}
