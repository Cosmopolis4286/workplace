export interface ReorderResponse {
  commerceName: string
  items: { product: unknown; quantity: number }[]
  unavailable: string[]
  priceChanges: { name: string; was: number; now: number }[]
}

const usd = (n: number) => `$${n.toFixed(2)}`

/**
 * Texto corto para decirle a la persona qué pasó al «pedir de nuevo»:
 * lo agregado y, aparte, lo que ya no está o cambió de precio.
 */
export function reorderSummary(res: ReorderResponse): { title: string; detail?: string; kind: 'success' | 'warning' | 'error' } {
  const added = res.items.length
  const notes: string[] = []
  if (res.unavailable.length) {
    notes.push(`Ya no está disponible: ${res.unavailable.join(', ')}.`)
  }
  if (res.priceChanges.length) {
    notes.push(
      'Cambió de precio: ' + res.priceChanges.map(c => `${c.name} (${usd(c.was)} → ${usd(c.now)})`).join(', ') + '.',
    )
  }
  const detail = notes.length ? notes.join(' ') : undefined
  if (!added) return { title: `Nada de ese pedido está disponible ahora en ${res.commerceName}`, detail, kind: 'error' }
  const title = `${added} producto${added === 1 ? '' : 's'} de ${res.commerceName} en tu carrito`
  return { title, detail, kind: notes.length ? 'warning' : 'success' }
}

/**
 * Id del pedido a repetir que llega en `?reorder=` (enlace del recordatorio).
 * Es entrada del navegador: solo se acepta algo con forma de id.
 */
export function reorderIdFromQuery(value: unknown): string | null {
  const v = Array.isArray(value) ? value[0] : value
  return typeof v === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : null
}

export interface ReorderSuggestion {
  orderId: string
  commerceId: string
  commerceName: string
  slug: string | null
  storeLogo: string | null
  openNow: boolean | null
  lastOrderedAt: string
  ordersCount: number
  favorite: boolean
  itemNames: string[]
  moreItems: number
}

/** «Pan, queso y 2 más» — lo del último pedido en una línea. */
export function itemsLine(s: Pick<ReorderSuggestion, 'itemNames' | 'moreItems'>): string {
  const names = s.itemNames
  if (!names.length) return ''
  const head = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
  if (!s.moreItems) return head
  return `${names.join(', ')} y ${s.moreItems} más`
}

/** «hace 3 días», «ayer», «hoy» (días enteros, hora local). */
export function ageLabel(iso: string, now: Date = new Date()): string {
  const t = new Date(iso)
  if (Number.isNaN(t.getTime())) return ''
  const day = (d: Date) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60_000) / 86_400_000)
  const days = Math.max(0, day(now) - day(t))
  if (days === 0) return 'hoy'
  if (days === 1) return 'ayer'
  if (days < 30) return `hace ${days} días`
  const months = Math.floor(days / 30)
  return months === 1 ? 'hace 1 mes' : `hace ${Math.min(months, 12)} meses`
}
