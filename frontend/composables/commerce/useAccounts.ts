import { ref } from 'vue'
import { useApi } from '../core/useApi'

// ─── Types ────────────────────────────────────────────────────────────────────

export type AccountStatus = 'PENDING' | 'PAID' | 'OVERDUE' | 'CANCELLED'

export interface Receivable {
  id: string
  description: string
  amount: number
  currencyCode: string
  exchangeRateValue: number
  amountUsd: number
  dueDate?: string | null
  status: AccountStatus
  paidAt?: string | null
  customerId?: string | null
  customer?: { id: string; name: string } | null
  orderId?: string | null
  // Suma de abonos en la moneda de la cuenta; saldo = amount - paidAmount.
  paidAmount: number
  payments?: ReceivablePayment[]
  // Derivado en el servidor: abierta y con fecha de vencimiento anterior a hoy
  isOverdue?: boolean
  daysOverdue?: number
  createdAt: string
}

export type AccountPaymentMethod = 'CASH' | 'PAGO_MOVIL' | 'TRANSFER' | 'OTHER'

export const ACCOUNT_PAYMENT_METHOD_LABELS: Record<AccountPaymentMethod, string> = {
  CASH: 'Efectivo',
  PAGO_MOVIL: 'Pago Móvil',
  TRANSFER: 'Transferencia',
  OTHER: 'Otro',
}

export interface ReceivablePayment {
  id: string
  amount: number
  currencyCode: string
  amountUsd: number
  appliedAmount: number
  method?: AccountPaymentMethod | null
  note?: string | null
  createdAt: string
}

export interface CreditWarning {
  limitUsd: number
  balanceUsd: number
  newBalanceUsd: number
}

export interface LedgerCustomer {
  id: string
  name: string
  phone?: string | null
  creditLimitUsd: number | null
}

export interface LedgerRow {
  customer: LedgerCustomer | null
  openCount: number
  balanceUsd: number
  oldestOpenAt: string
  lastPaymentAt: string | null
  overLimit: boolean
  /** Cuentas abiertas con fecha de vencimiento ya pasada. */
  overdueCount: number
  maxDaysOverdue: number
  /** Último recordatorio enviado por el comercio (WhatsApp). */
  lastRemindedAt: string | null
}

export interface CustomerLedger {
  customer: LedgerCustomer
  balanceUsd: number
  receivables: (Receivable & { balance: number; balanceUsd: number })[]
}

export interface CreatePaymentPayload {
  amount: number
  currencyCode: string
  method?: AccountPaymentMethod
  note?: string
}

/** Saldo pendiente de una cuenta, en su moneda. */
export function receivableBalance(r: Pick<Receivable, 'amount' | 'paidAmount'>) {
  return Math.max(0, +(Number(r.amount) - Number(r.paidAmount ?? 0)).toFixed(2))
}

export interface Payable {
  id: string
  description: string
  amount: number
  currencyCode: string
  exchangeRateValue: number
  amountUsd: number
  dueDate?: string | null
  status: AccountStatus
  paidAt?: string | null
  supplierId?: string | null
  supplier?: { id: string; name: string } | null
  purchaseId?: string | null
  isOverdue?: boolean
  daysOverdue?: number
  createdAt: string
}

export interface ReplacementRisk {
  id: string
  currencyCode: string
  hasExposure: boolean
  message?: string
  originalRate?: number
  currentRate?: number
  rateChangePct?: number
  originalAmountUsd?: number
  currentAmountUsd?: number
  valueLossUsd?: number
}

export interface CreateReceivablePayload {
  description: string
  amount: number
  currencyCode: string
  customerId?: string
  // Cliente nuevo de la libreta (sin customerId).
  customerName?: string
  customerPhone?: string
  orderId?: string
  dueDate?: string
}

export interface CreatePayablePayload {
  description: string
  amount: number
  currencyCode: string
  supplierId?: string
  purchaseId?: string
  dueDate?: string
}

// ─── Global reactive state ────────────────────────────────────────────────────

const receivables = ref<Receivable[]>([])
const ledger = ref<LedgerRow[]>([])
const ledgerTotalUsd = ref(0)
const payables = ref<Payable[]>([])
const loading = ref(false)
const error = ref<string | null>(null)

// ─── Composable ───────────────────────────────────────────────────────────────

export function useAccounts() {
  const { get, post, patch, del } = useApi()

  async function loadReceivables(status?: AccountStatus) {
    loading.value = true
    error.value = null
    try {
      const qs = status ? `?status=${status}` : ''
      receivables.value = await get<Receivable[]>(`/accounts/receivables${qs}`)
    } catch (e: any) {
      error.value = e?.message
    } finally {
      loading.value = false
    }
  }

  async function loadPayables(status?: AccountStatus) {
    loading.value = true
    error.value = null
    try {
      const qs = status ? `?status=${status}` : ''
      payables.value = await get<Payable[]>(`/accounts/payables${qs}`)
    } catch (e: any) {
      error.value = e?.message
    } finally {
      loading.value = false
    }
  }

  async function loadLedger() {
    loading.value = true
    error.value = null
    try {
      const res = await get<{ totalUsd: number; customers: LedgerRow[] }>('/accounts/receivables/by-customer')
      ledger.value = res.customers
      ledgerTotalUsd.value = res.totalUsd
    } catch (e: any) {
      error.value = e?.message
    } finally {
      loading.value = false
    }
  }

  /** El comercio avisó a este cliente: se guarda la fecha y se refleja en el libro. */
  async function markReminded(customerId: string) {
    try {
      await post(`/accounts/receivables/customers/${customerId}/reminded`, {})
      const row = ledger.value.find(r => r.customer?.id === customerId)
      if (row) row.lastRemindedAt = new Date().toISOString()
    } catch {
      // El recordatorio ya salió por WhatsApp; no se molesta al usuario si el registro falla.
    }
  }

  async function loadCustomerLedger(customerId: string): Promise<CustomerLedger | null> {
    try {
      return await get<CustomerLedger>(`/accounts/receivables/customers/${customerId}`)
    } catch (e: any) {
      error.value = e?.message
      return null
    }
  }

  async function updateCreditLimit(customerId: string, creditLimitUsd: number | null): Promise<boolean> {
    try {
      await patch(`/accounts/receivables/customers/${customerId}/credit-limit`, { creditLimitUsd })
      return true
    } catch (e: any) {
      error.value = e?.message
      return false
    }
  }

  async function addPayment(id: string, payload: CreatePaymentPayload): Promise<Receivable | null> {
    error.value = null
    try {
      const updated = await post<Receivable>(`/accounts/receivables/${id}/payments`, payload)
      const idx = receivables.value.findIndex(r => r.id === id)
      if (idx !== -1) receivables.value[idx] = updated
      return updated
    } catch (e: any) {
      error.value = e?.message
      return null
    }
  }

  async function createReceivable(
    payload: CreateReceivablePayload,
  ): Promise<(Receivable & { creditWarning?: CreditWarning | null }) | null> {
    error.value = null
    try {
      const receivable = await post<Receivable & { creditWarning?: CreditWarning | null }>('/accounts/receivables', payload)
      receivables.value.unshift(receivable)
      return receivable
    } catch (e: any) {
      error.value = e?.message
      return null
    }
  }

  async function createPayable(payload: CreatePayablePayload): Promise<Payable | null> {
    error.value = null
    try {
      const payable = await post<Payable>('/accounts/payables', payload)
      payables.value.unshift(payable)
      return payable
    } catch (e: any) {
      error.value = e?.message
      return null
    }
  }

  async function markReceivableAsPaid(id: string, method?: AccountPaymentMethod): Promise<boolean> {
    try {
      const updated = await patch<Receivable>(`/accounts/receivables/${id}/paid`, method ? { method } : {})
      const idx = receivables.value.findIndex(r => r.id === id)
      if (idx !== -1) receivables.value[idx] = updated
      return true
    } catch (e: any) {
      error.value = e?.message
      return false
    }
  }

  async function markPayableAsPaid(id: string): Promise<boolean> {
    try {
      const updated = await patch<Payable>(`/accounts/payables/${id}/paid`, {})
      const idx = payables.value.findIndex(p => p.id === id)
      if (idx !== -1) payables.value[idx] = updated
      return true
    } catch (e: any) {
      error.value = e?.message
      return false
    }
  }

  async function deleteReceivable(id: string): Promise<boolean> {
    try {
      await del(`/accounts/receivables/${id}`)
      receivables.value = receivables.value.filter(r => r.id !== id)
      return true
    } catch (e: any) {
      error.value = e?.message
      return false
    }
  }

  async function deletePayable(id: string): Promise<boolean> {
    try {
      await del(`/accounts/payables/${id}`)
      payables.value = payables.value.filter(p => p.id !== id)
      return true
    } catch (e: any) {
      error.value = e?.message
      return false
    }
  }

  async function getReplacementRisk(id: string): Promise<ReplacementRisk | null> {
    try {
      return await get<ReplacementRisk>(`/accounts/receivables/${id}/replacement-risk`)
    } catch {
      return null
    }
  }

  return {
    // state
    receivables,
    ledger,
    ledgerTotalUsd,
    payables,
    loading,
    error,
    // actions
    loadReceivables,
    loadLedger,
    markReminded,
    loadCustomerLedger,
    updateCreditLimit,
    addPayment,
    loadPayables,
    createReceivable,
    createPayable,
    markReceivableAsPaid,
    markPayableAsPaid,
    deleteReceivable,
    deletePayable,
    getReplacementRisk,
  }
}
