// Cierre del día: tipos y texto para compartir.

export interface DayClose {
  date: string
  sales: {
    count: number
    usd: number
    ves: number
    byMethodUsd: { method: string; total: number; count: number }[]
    byMethodVes: { method: string; total: number; count: number }[]
  }
  purchases: number
  expenses: number
  netUsd: number
  losses: { costUsd: number; count: number }
  cash: { closedAt: string; difference: number | null; differenceVes: number | null }[]
}

export const METHOD_LABEL: Record<string, string> = {
  CASH: 'Efectivo',
  CARD: 'Tarjeta',
  TRANSFER: 'Transferencia',
  ONLINE: 'En línea',
  CASHEA: 'Cashea',
  KRECE: 'Krece',
  PAGO_MOVIL: 'Pago móvil',
  ZELLE: 'Zelle',
  OTHER: 'Otro',
}

export const methodLabel = (m: string) => METHOD_LABEL[m] ?? m

const usd = (n: number) => '$' + n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const bs = (n: number) => 'Bs ' + n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** AAAA-MM-DD → «23 de diciembre de 2026». */
export function dateLabel(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd)
  if (!m) return ymd
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)).toLocaleDateString('es-VE', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  })
}

/** Cambia un AAAA-MM-DD en `delta` días. */
export function shiftDay(ymd: string, delta: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd)
  if (!m) return ymd
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + delta, 12)).toISOString().slice(0, 10)
}

function diffText(label: string, d: number | null, fmt: (n: number) => string): string | null {
  if (d === null) return null
  if (Math.abs(d) < 0.005) return `${label}: cuadró`
  return `${label}: ${d > 0 ? 'sobran' : 'faltan'} ${fmt(Math.abs(d))}`
}

/** Resumen para enviar por WhatsApp al terminar el día. */
export function dayCloseText(c: DayClose, businessName?: string | null): string {
  const lines: string[] = []
  lines.push(`Cierre del ${dateLabel(c.date)}${businessName?.trim() ? ` — ${businessName.trim()}` : ''}`)
  lines.push('')
  if (c.sales.count === 0) {
    lines.push('Ventas: sin ventas registradas')
  } else {
    lines.push(`Ventas: ${usd(c.sales.usd)}${c.sales.ves > 0 ? ` + ${bs(c.sales.ves)}` : ''} (${c.sales.count} ${c.sales.count === 1 ? 'venta' : 'ventas'})`)
    for (const m of c.sales.byMethodUsd) lines.push(`  · ${methodLabel(m.method)}: ${usd(m.total)}`)
    for (const m of c.sales.byMethodVes) lines.push(`  · ${methodLabel(m.method)} en Bs: ${bs(m.total)}`)
  }
  if (c.purchases > 0) lines.push(`Compras: ${usd(c.purchases)}`)
  if (c.expenses > 0) lines.push(`Gastos: ${usd(c.expenses)}`)
  if (c.losses.count > 0) lines.push(`Mermas: ${usd(c.losses.costUsd)} (${c.losses.count})`)
  lines.push(`Queda del día en $: ${c.netUsd < 0 ? '-' : ''}${usd(Math.abs(c.netUsd))}`)
  for (const s of c.cash) {
    const parts = [diffText('$', s.difference, usd), diffText('Bs', s.differenceVes, bs)].filter(Boolean)
    if (parts.length) lines.push(`Caja: ${parts.join(' · ')}`)
  }
  lines.push('')
  lines.push('Resumen llevado en WorkPlace. «Queda del día» es ventas en $ menos compras y gastos de ese día; no incluye lo cobrado en Bs ni lo que se fió.')
  return lines.join('\n')
}
