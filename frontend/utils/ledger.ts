export interface LedgerDebt {
  id: string
  description: string
  currencyCode: string
  balance: number
  balanceUsd: number
  dueDate: string | null
  isOverdue: boolean
  daysOverdue: number
}

export interface LedgerStore {
  commerceId: string
  commerceName: string
  slug: string | null
  totalUsd: number
  debts: LedgerDebt[]
}

const DAY = 24 * 60 * 60 * 1000

/** «Vence hoy», «Vence en 2 días», «Vencida hace 3 días» o «Sin fecha de pago». */
export function debtDueLabel(d: Pick<LedgerDebt, 'dueDate' | 'isOverdue' | 'daysOverdue'>, now: Date = new Date()): string {
  if (d.isOverdue) return `Vencida hace ${d.daysOverdue} ${d.daysOverdue === 1 ? 'día' : 'días'}`
  if (!d.dueDate) return 'Sin fecha de pago'
  const due = new Date(`${d.dueDate.slice(0, 10)}T00:00:00Z`).getTime()
  const today = new Date(`${new Date(now.getTime() - 4 * 60 * 60 * 1000).toISOString().slice(0, 10)}T00:00:00Z`).getTime()
  const days = Math.round((due - today) / DAY)
  if (days <= 0) return 'Vence hoy'
  if (days === 1) return 'Vence mañana'
  return `Vence en ${days} días`
}
