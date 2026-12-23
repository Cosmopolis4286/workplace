// Estado de ingresos y gastos del mes: formato del resumen para compartir.

export interface IncomeStatement {
  month: string
  isFreelancer: boolean
  income: {
    orders: number
    counterSalesUsd: number
    counterSalesVes: number
    counterSalesVesInUsd: number
    vesConverted: boolean
    services: number
    total: number
  }
  purchases: number
  expenses: { total: number; byCategory: { name: string; total: number }[] }
  net: number
  marginPct: number | null
  vesPerUsd: number | null
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** «2026-12» → «diciembre 2026». Devuelve el texto tal cual si no es AAAA-MM. */
export function monthLabel(month: string): string {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month)
  return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : month
}

/** Mes anterior o siguiente de un AAAA-MM. */
export function shiftMonth(month: string, delta: number): string {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month)
  if (!m) return month
  const total = Number(m[1]) * 12 + (Number(m[2]) - 1) + delta
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

const usd = (n: number) =>
  '$' + n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * Resumen en texto para enviar por WhatsApp o pegar donde lo pidan. Dice qué es
 * aproximado (Bs a la tasa de hoy) y que es un resumen del propio negocio, no
 * un documento oficial.
 */
export function statementText(s: IncomeStatement, businessName?: string | null): string {
  const lines: string[] = []
  lines.push(`Resumen de ingresos y gastos — ${monthLabel(s.month)}${businessName?.trim() ? ` — ${businessName.trim()}` : ''}`)
  lines.push('')
  lines.push(`Ingresos: ${usd(s.income.total)}`)
  if (s.income.orders > 0) lines.push(`  · Pedidos: ${usd(s.income.orders)}`)
  if (s.income.counterSalesUsd > 0) lines.push(`  · Ventas de mostrador en $: ${usd(s.income.counterSalesUsd)}`)
  if (s.income.counterSalesVes > 0) {
    lines.push(
      s.income.vesConverted
        ? `  · Ventas de mostrador en Bs: Bs ${s.income.counterSalesVes.toLocaleString('es-VE', { minimumFractionDigits: 2 })} (≈ ${usd(s.income.counterSalesVesInUsd)})`
        : `  · Ventas de mostrador en Bs: Bs ${s.income.counterSalesVes.toLocaleString('es-VE', { minimumFractionDigits: 2 })} (sin sumar al total: no hay tasa)`,
    )
  }
  if (s.income.services > 0) lines.push(`  · Servicios: ${usd(s.income.services)}`)
  if (!s.isFreelancer) {
    lines.push(`Compras de mercancía: ${usd(s.purchases)}`)
    lines.push(`Gastos: ${usd(s.expenses.total)}`)
    for (const c of s.expenses.byCategory.slice(0, 5)) lines.push(`  · ${c.name}: ${usd(c.total)}`)
    lines.push(`Queda: ${s.net < 0 ? '-' : ''}${usd(Math.abs(s.net))}${s.marginPct !== null ? ` (${s.marginPct.toString().replace('.', ',')} % de los ingresos)` : ''}`)
  }
  lines.push('')
  lines.push('Resumen llevado en WorkPlace. Es un registro propio del negocio, no un documento oficial. Los Bs se convierten a la tasa del día en que se generó.')
  return lines.join('\n')
}
