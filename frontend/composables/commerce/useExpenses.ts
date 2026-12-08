import { ref, computed } from 'vue'
import { useApi } from '../core/useApi'
import { useUserPreferences } from '../users/useUserPreferences'

// ─── Types ────────────────────────────────────────────────────────────────────

export type ExpenseType = 'FIXED' | 'OPERATIONAL' | 'EXTRAORDINARY'
export type ExpenseStatus = 'PENDING' | 'PAID' | 'OVERDUE' | 'CANCELLED'
export type ExpenseRecurrence = 'NONE' | 'WEEKLY' | 'MONTHLY'
export type ExpensePaymentMethod = 'CASH' | 'TRANSFER' | 'CARD' | 'CHECK'

export interface ExpenseCategoryMin {
  id: string
  name: string
  color: string
}

export interface Expense {
  id: string
  description: string
  amount: number
  date: string
  type: ExpenseType
  status: ExpenseStatus
  paymentMethod: ExpensePaymentMethod
  paidAt?: string | null
  recurrence?: ExpenseRecurrence
  supplier?: string
  receipt?: string
  notes?: string
  categoryId?: string
  category?: ExpenseCategoryMin
  commerceId: string
  createdAt: string
  updatedAt: string
}

export interface ExpenseCategory {
  id: string
  name: string
  color: string
  budget: number
  commerceId: string
  _count?: { expenses: number }
  createdAt: string
  updatedAt: string
}

export interface ExpenseBudgetRow {
  categoryId: string | null
  name: string
  color: string
  budget: number
  spent: number
  percent: number | null
}

export interface ExpenseDueItem {
  id: string
  description: string
  amount: number
  date: string
}

export interface ExpenseStats {
  totalMonthly: number
  totalPrevMonth: number
  changeVsPrev: number
  pendingAmount: number
  pendingCount: number
  paidAmount: number
  overdueAmount: number
  overdueCount: number
  totalCount: number
  budgetTotal: number
  budgetUsed: number
  dailyAverage: number
  // Gasto del mes por categoría frente a su presupuesto (todo el mes, no solo
  // lo que hay en la página cargada).
  byCategory: ExpenseBudgetRow[]
  overdue: ExpenseDueItem[]
  dueSoon: ExpenseDueItem[]
  trend: { month: string; total: number }[]
}

export interface ExpenseFilters {
  status?: ExpenseStatus
  type?: ExpenseType
  categoryId?: string
  search?: string
  dateFrom?: string
  dateTo?: string
  page?: number
  limit?: number
}

export interface CreateExpensePayload {
  description: string
  amount: number
  date: string
  type?: ExpenseType
  status?: ExpenseStatus
  paymentMethod?: ExpensePaymentMethod
  recurrence?: ExpenseRecurrence
  supplier?: string
  receipt?: string
  notes?: string
  // null quita la categoría
  categoryId?: string | null
}

// ─── Label / style maps ───────────────────────────────────────────────────────

export const EXPENSE_TYPE_LABELS: Record<ExpenseType, string> = {
  FIXED:         'Fijo',
  OPERATIONAL:   'Operativo',
  EXTRAORDINARY: 'Extraordinario',
}

export const EXPENSE_TYPE_CLASSES: Record<ExpenseType, string> = {
  FIXED:         'bg-blue-100 text-blue-800',
  OPERATIONAL:   'bg-indigo-100 text-indigo-800',
  EXTRAORDINARY: 'bg-orange-100 text-orange-800',
}

export const EXPENSE_STATUS_LABELS: Record<ExpenseStatus, string> = {
  PENDING:   'Pendiente',
  PAID:      'Pagado',
  OVERDUE:   'Vencido',
  CANCELLED: 'Cancelado',
}

export const EXPENSE_STATUS_CLASSES: Record<ExpenseStatus, string> = {
  PENDING:   'bg-yellow-100 text-yellow-800',
  PAID:      'bg-green-100 text-green-800',
  OVERDUE:   'bg-red-100 text-red-800',
  CANCELLED: 'bg-gray-100 text-gray-600',
}

export const EXPENSE_PAYMENT_METHOD_LABELS: Record<ExpensePaymentMethod, string> = {
  CASH:     'Efectivo',
  TRANSFER: 'Transferencia',
  CARD:     'Tarjeta',
  CHECK:    'Cheque',
}

// ─── Global reactive state ────────────────────────────────────────────────────

const expenses   = ref<Expense[]>([])
const categories = ref<ExpenseCategory[]>([])
const stats      = ref<ExpenseStats>({
  totalMonthly: 0,
  totalPrevMonth: 0,
  changeVsPrev: 0,
  pendingAmount: 0,
  paidAmount: 0,
  overdueAmount: 0,
  totalCount: 0,
  budgetTotal: 0,
  budgetUsed: 0,
  dailyAverage: 0,
  pendingCount: 0,
  overdueCount: 0,
  byCategory: [],
  overdue: [],
  dueSoon: [],
  trend: [],
})
const loading           = ref(false)
const loadingCategories = ref(false)
const loadingStats      = ref(false)
const error             = ref<string | null>(null)
const totalCount        = ref(0)
const currentPage       = ref(1)
const filteredTotal     = ref(0)

// Cancela la request de loadExpenses() en vuelo cuando llega una nueva (ej.
// filtro con debounce disparado antes de que la respuesta anterior llegue),
// para que una respuesta lenta no sobrescriba resultados más recientes.
let loadExpensesController: AbortController | null = null

// ─── Composable ───────────────────────────────────────────────────────────────

export function useExpenses() {
  const { get, post, put, patch, del } = useApi()

  // ── Computed ───────────────────────────────────────────────────────────────
  const pendingExpenses = computed(() => expenses.value.filter(e => e.status === 'PENDING'))
  // Vencidos reales (de toda la cuenta), no solo los de la página cargada.
  const overdueExpenses = computed(() => stats.value.overdue)

  const { formatCurrency: _fmt } = useUserPreferences()
  function formatCurrency(value: number) { return _fmt.value(value) }

  // ── Stats ──────────────────────────────────────────────────────────────────
  async function loadStats() {
    loadingStats.value = true
    try {
      stats.value = await get<ExpenseStats>('/expenses/stats')
    } catch (e: any) {
      error.value = e?.message
    } finally {
      loadingStats.value = false
    }
  }

  // ── Categories ─────────────────────────────────────────────────────────────
  async function loadCategories() {
    loadingCategories.value = true
    try {
      categories.value = await get<ExpenseCategory[]>('/expenses/categories')
    } catch (e: any) {
      error.value = e?.message
    } finally {
      loadingCategories.value = false
    }
  }

  async function createCategory(payload: { name: string; color?: string; budget?: number }) {
    const cat = await post<ExpenseCategory>('/expenses/categories', payload)
    categories.value.push(cat)
    return cat
  }

  async function updateCategory(id: string, payload: { name?: string; color?: string; budget?: number }) {
    const updated = await put<ExpenseCategory>(`/expenses/categories/${id}`, payload)
    const idx = categories.value.findIndex(c => c.id === id)
    if (idx !== -1) categories.value[idx] = updated
    return updated
  }

  async function deleteCategory(id: string) {
    await del(`/expenses/categories/${id}`)
    categories.value = categories.value.filter(c => c.id !== id)
  }

  // ── Expenses ───────────────────────────────────────────────────────────────
  async function loadExpenses(filters: ExpenseFilters = {}) {
    loadExpensesController?.abort()
    const controller = new AbortController()
    loadExpensesController = controller

    loading.value = true
    error.value   = null
    try {
      const params = new URLSearchParams()
      Object.entries(filters).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') params.set(k, String(v))
      })
      const qs  = params.toString()
      const res = await get<{ data: Expense[]; total: number; page: number; filteredTotal: number }>(`/expenses${qs ? '?' + qs : ''}`, { signal: controller.signal })
      if (controller.signal.aborted) return
      expenses.value    = res.data
      totalCount.value  = res.total
      currentPage.value = res.page
      filteredTotal.value = res.filteredTotal ?? 0
    } catch (e: any) {
      if (controller.signal.aborted) return
      error.value = e?.message
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  }

  async function createExpense(payload: CreateExpensePayload): Promise<Expense | null> {
    loading.value = true
    error.value   = null
    try {
      const expense = await post<Expense>('/expenses', payload)
      expenses.value.unshift(expense)
      totalCount.value++
      await loadStats()
      return expense
    } catch (e: any) {
      error.value = e?.message
      return null
    } finally {
      loading.value = false
    }
  }

  async function updateExpense(id: string, payload: Partial<CreateExpensePayload>): Promise<Expense | null> {
    error.value = null
    try {
      const updated = await put<Expense>(`/expenses/${id}`, payload)
      const idx = expenses.value.findIndex(e => e.id === id)
      if (idx !== -1) expenses.value[idx] = updated
      await loadStats()
      return updated
    } catch (e: any) {
      error.value = e?.message
      return null
    }
  }

  async function updateExpenseStatus(id: string, status: ExpenseStatus): Promise<boolean> {
    error.value = null
    try {
      const updated = await patch<Expense>(`/expenses/${id}/status`, { status })
      const idx = expenses.value.findIndex(e => e.id === id)
      if (idx !== -1) expenses.value[idx] = { ...expenses.value[idx], status: updated.status, paidAt: updated.paidAt }
      await loadStats()
      return true
    } catch (e: any) {
      error.value = e?.message
      return false
    }
  }

  async function deleteExpense(id: string): Promise<boolean> {
    error.value = null
    try {
      await del(`/expenses/${id}`)
      expenses.value = expenses.value.filter(e => e.id !== id)
      totalCount.value--
      await loadStats()
      return true
    } catch (e: any) {
      error.value = e?.message
      return false
    }
  }

  // CSV del backend con los mismos filtros (hasta 5000 filas, no solo la página).
  async function exportCsv(filters: ExpenseFilters = {}) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([k, v]) => {
      if (k !== 'page' && k !== 'limit' && v !== undefined && v !== null && v !== '') params.set(k, String(v))
    })
    const qs = params.toString()
    const blob = await get<Blob>(`/expenses/export${qs ? '?' + qs : ''}`, { parseAs: 'blob' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `gastos-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  // La foto del recibo es privada: se pide autenticada y se abre como blob.
  async function openReceiptImage(id: string) {
    const blob = await get<Blob>(`/expenses/${id}/receipt-image`, { parseAs: 'blob' })
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank', 'noopener')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  async function uploadReceipt(id: string, file: File): Promise<Expense | null> {
    error.value = null
    try {
      const formData = new FormData()
      formData.append('receipt', file)
      const updated = await post<Expense>(`/expenses/${id}/receipt`, formData)
      const idx = expenses.value.findIndex(e => e.id === id)
      if (idx !== -1) expenses.value[idx] = updated
      return updated
    } catch (e: any) {
      error.value = e?.message
      return null
    }
  }

  return {
    // state
    expenses,
    categories,
    stats,
    loading,
    loadingCategories,
    loadingStats,
    error,
    totalCount,
    currentPage,
    filteredTotal,
    // computed
    pendingExpenses,
    overdueExpenses,
    // helpers
    formatCurrency,
    // actions
    loadStats,
    loadCategories,
    createCategory,
    updateCategory,
    deleteCategory,
    loadExpenses,
    createExpense,
    updateExpense,
    updateExpenseStatus,
    deleteExpense,
    uploadReceipt,
    openReceiptImage,
    exportCsv,
  }
}
