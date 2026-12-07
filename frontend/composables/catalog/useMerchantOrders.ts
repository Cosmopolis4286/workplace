import { ref, computed } from 'vue'
import { useApi } from '../core/useApi'
import { useUserPreferences } from '../users/useUserPreferences'
import { getApiErrorCode } from '../core/useApiErrors'

// ─── Types ────────────────────────────────────────────────────────────────────

export type OrderStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'READY'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED'

export type OrderType = 'IMMEDIATE' | 'SCHEDULED' | 'TAKEAWAY' | 'DINE_IN'
export type PaymentMethod = 'CASH' | 'CARD' | 'TRANSFER' | 'ONLINE' | 'CASHEA' | 'KRECE'
export type PaymentStatus = 'PENDING' | 'PAID' | 'REFUNDED'

export interface OrderItem {
  id: string
  orderId: string
  productId?: string
  productName: string
  quantity: number
  unitPrice: number
  subtotal: number
  notes?: string
  createdAt: string
}

export interface Order {
  id: string
  orderNumber: string
  customerName: string
  customerPhone?: string
  customerEmail?: string
  deliveryAddress?: string
  notes?: string
  status: OrderStatus
  orderType: OrderType
  paymentMethod: PaymentMethod
  paymentStatus: PaymentStatus
  subtotal: number
  tax: number
  deliveryFee: number
  discount: number
  total: number
  platformFeeRate?: number | null
  platformFeeAmount?: number | null
  platformFeePayer?: 'CLIENT' | 'PROVIDER' | null
  scheduledAt?: string
  completedAt?: string
  cancelledAt?: string
  cancelReason?: string
  customerId?: string
  customer?: { id: string; name: string; segment: string; totalOrders?: number }
  items: OrderItem[]
  itemCount?: number
  commerceId: string
  commerce?: { id: string; name: string; avatar?: string | null } | null
  createdAt: string
  updatedAt: string
}

export interface OrderStats {
  totalOrders: number
  activeOrders: number
  pendingOrders: number
  completedOrders: number
  cancelledOrders: number
  monthlyRevenue: number
  avgTicket: number
  /** Pedidos completados en el mes (base del ticket promedio). */
  monthlyCompletedOrders: number
  previousMonthlyRevenue: number
  /** Moneda en que están los importes (USD por defecto). */
  currency: string
  period: { from: string; to: string; timeZone: string } | null
  byStatus: Record<string, number>
  unpaid: { count: number; amount: number }
  byPaymentMethod: { method: string; count: number }[]
}

/** El módulo no está disponible para este negocio (plan, categoría o sin comercio). */
export interface ModuleBlock {
  code: 'MODULE_NOT_IN_PLAN' | 'MODULE_NOT_IN_CATEGORY' | 'COMMERCE_REQUIRED'
  module: string | null
  message: string
}

export interface CreateOrderItemPayload {
  productId?: string
  productName: string
  quantity: number
  unitPrice: number
  notes?: string
}

export interface CreateOrderPayload {
  customerName: string
  customerPhone?: string
  customerEmail?: string
  deliveryAddress?: string
  notes?: string
  orderType?: OrderType
  paymentMethod?: PaymentMethod
  deliveryFee?: number
  discount?: number
  scheduledAt?: string
  customerId?: string
  items: CreateOrderItemPayload[]
}

export interface UpdateOrderPayload {
  status?: OrderStatus
  paymentMethod?: PaymentMethod
  paymentStatus?: PaymentStatus
  deliveryAddress?: string
  notes?: string
  cancelReason?: string
}

export interface OrderFilters {
  status?: OrderStatus
  orderType?: OrderType
  search?: string
  dateFrom?: string
  dateTo?: string
  page?: number
  limit?: number
}

// ─── Status maps ──────────────────────────────────────────────────────────────

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING:          'Pendiente',
  CONFIRMED:        'Confirmado',
  PREPARING:        'Preparando',
  READY:            'Listo',
  OUT_FOR_DELIVERY: 'En Entrega',
  DELIVERED:        'Entregado',
  CANCELLED:        'Cancelado',
}

export const ORDER_STATUS_CLASSES: Record<OrderStatus, string> = {
  PENDING:          'bg-yellow-100 text-yellow-800',
  CONFIRMED:        'bg-blue-100 text-blue-800',
  PREPARING:        'bg-indigo-100 text-indigo-800',
  READY:            'bg-green-100 text-green-800',
  OUT_FOR_DELIVERY: 'bg-purple-100 text-purple-800',
  DELIVERED:        'bg-gray-100 text-gray-700',
  CANCELLED:        'bg-red-100 text-red-800',
}

export const ORDER_TYPE_LABELS: Record<OrderType, string> = {
  IMMEDIATE: 'Inmediato',
  SCHEDULED: 'Programado',
  TAKEAWAY:  'Para Llevar',
  DINE_IN:   'En Sitio',
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH:     'Efectivo',
  CARD:     'Tarjeta',
  TRANSFER: 'Transferencia',
  ONLINE:   'En Línea',
  CASHEA:   'Cashea (BNPL)',
  KRECE:    'Krece (BNPL)',
}

// Valid next statuses for progression UI
export const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  PENDING:          ['CONFIRMED', 'CANCELLED'],
  CONFIRMED:        ['PREPARING', 'CANCELLED'],
  PREPARING:        ['READY', 'CANCELLED'],
  READY:            ['OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
}

// ─── Active statuses (non-terminal) ──────────────────────────────────────────
const ACTIVE_STATUSES: OrderStatus[] = ['PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY']

// ─── Composable ───────────────────────────────────────────────────────────────

const orders    = ref<Order[]>([])
const stats     = ref<OrderStats>({
  totalOrders: 0,
  activeOrders: 0,
  pendingOrders: 0,
  completedOrders: 0,
  cancelledOrders: 0,
  monthlyRevenue: 0,
  avgTicket: 0,
  monthlyCompletedOrders: 0,
  previousMonthlyRevenue: 0,
  currency: 'USD',
  period: null,
  byStatus: {},
  unpaid: { count: 0, amount: 0 },
  byPaymentMethod: [],
})
const moduleBlock    = ref<ModuleBlock | null>(null)
const loading        = ref(false)
const loadingStats   = ref(false)
const error          = ref<string | null>(null)
const totalCount     = ref(0)
const currentPage    = ref(1)

// Cancela la request de loadOrders() en vuelo cuando llega una nueva (ej.
// filtro con debounce disparado antes de que la respuesta anterior llegue),
// para que una respuesta lenta no sobrescriba resultados más recientes.
let loadOrdersController: AbortController | null = null

export function useMerchantOrders() {
  const { get, post, put, patch, del } = useApi()

  const activeOrders  = computed(() => orders.value.filter(o => ACTIVE_STATUSES.includes(o.status)))
  const recentOrders  = computed(() => orders.value.filter(o => !ACTIVE_STATUSES.includes(o.status)))

  // ── Load stats ──────────────────────────────────────────────────────────────
  async function loadStats() {
    loadingStats.value = true
    try {
      stats.value = { ...stats.value, ...(await get<OrderStats>('/orders/stats')) }
      moduleBlock.value = null
    } catch (e: any) {
      const code = getApiErrorCode(e)
      if (code === 'MODULE_NOT_IN_PLAN' || code === 'MODULE_NOT_IN_CATEGORY' || code === 'COMMERCE_REQUIRED') {
        // No es un fallo: este negocio no tiene el módulo. La página muestra
        // un estado propio en vez de un banner rojo con texto técnico.
        moduleBlock.value = { code, module: e?.data?.module ?? null, message: e?.data?.message ?? e?.message }
      } else {
        error.value = e?.message
      }
    } finally {
      loadingStats.value = false
    }
  }

  // ── Load orders ─────────────────────────────────────────────────────────────
  async function loadOrders(filters: OrderFilters = {}) {
    loadOrdersController?.abort()
    const controller = new AbortController()
    loadOrdersController = controller

    loading.value = true
    error.value   = null
    try {
      const params = new URLSearchParams()
      Object.entries(filters).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') params.set(k, String(v))
      })
      const qs = params.toString()
      const res = await get<{ data: Order[]; total: number; page: number }>(`/orders${qs ? '?' + qs : ''}`, { signal: controller.signal })
      if (controller.signal.aborted) return
      orders.value   = res.data
      totalCount.value = res.total
      currentPage.value = res.page
    } catch (e: any) {
      if (controller.signal.aborted) return
      error.value = e?.message
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  }

  // ── Create order ────────────────────────────────────────────────────────────
  async function createOrder(payload: CreateOrderPayload): Promise<Order | null> {
    loading.value = true
    error.value   = null
    try {
      const order = await post<Order>('/orders', payload)
      orders.value.unshift({ ...order, itemCount: order.items?.length ?? 0 })
      await loadStats()
      return order
    } catch (e: any) {
      error.value = e?.message
      return null
    } finally {
      loading.value = false
    }
  }

  // ── Update order (full) ─────────────────────────────────────────────────────
  async function updateOrder(id: string, payload: UpdateOrderPayload): Promise<Order | null> {
    try {
      const updated = await put<Order>(`/orders/${id}`, payload)
      const idx = orders.value.findIndex(o => o.id === id)
      if (idx !== -1) orders.value[idx] = { ...updated, itemCount: updated.items?.length ?? 0 }
      await loadStats()
      return updated
    } catch (e: any) {
      error.value = e?.message
      return null
    }
  }

  // ── Patch status ────────────────────────────────────────────────────────────
  async function updateStatus(id: string, status: OrderStatus, cancelReason?: string): Promise<boolean> {
    try {
      const updated = await patch<Order>(`/orders/${id}/status`, { status, cancelReason })
      const idx = orders.value.findIndex(o => o.id === id)
      if (idx !== -1) orders.value[idx] = { ...updated, itemCount: updated.items?.length ?? 0 }
      await loadStats()
      return true
    } catch (e: any) {
      error.value = e?.message
      return false
    }
  }

  // ── Delete order ─────────────────────────────────────────────────────────────
  async function deleteOrder(id: string): Promise<boolean> {
    try {
      await del(`/orders/${id}`)
      orders.value = orders.value.filter(o => o.id !== id)
      await loadStats()
      return true
    } catch (e: any) {
      error.value = e?.message
      return false
    }
  }

  // ── Get single ───────────────────────────────────────────────────────────────
  async function getOrder(id: string): Promise<Order | null> {
    try {
      return await get<Order>(`/orders/${id}`)
    } catch (e: any) {
      error.value = e?.message
      return null
    }
  }

  // ── BNPL (Cashea / Krece) ───────────────────────────────────────────────────
  async function getEligibleBnplProviders(): Promise<('CASHEA' | 'KRECE')[]> {
    try {
      return await get<('CASHEA' | 'KRECE')[]>('/bnpl/eligible-providers')
    } catch {
      return []
    }
  }

  async function initiateBnpl(orderId: string, provider: 'CASHEA' | 'KRECE'): Promise<{ transactionId: string; checkoutUrl: string; expiresAt: string | null } | null> {
    try {
      return await post(`/bnpl/orders/${orderId}/initiate`, { provider })
    } catch (e: any) {
      error.value = e?.message
      return null
    }
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────
  const { formatCurrency: _fmt, formatMoneyParts: _parts } = useUserPreferences()
  function formatMoneyParts(value: number) { return _parts.value(value, stats.value.currency) }
  // Los importes del comercio están en su moneda (stats.currency, USD por
  // defecto); se convierten a la que el usuario eligió ver.
  function formatCurrency(value: number) { return _fmt.value(value, stats.value.currency) }

  function formatDate(dateString?: string) {
    if (!dateString) return '—'
    return new Date(dateString).toLocaleDateString('es-ES', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    })
  }

  return {
    // state
    orders,
    stats,
    moduleBlock,
    loading,
    loadingStats,
    error,
    totalCount,
    currentPage,
    // computed
    activeOrders,
    recentOrders,
    // actions
    loadOrders,
    loadStats,
    createOrder,
    updateOrder,
    updateStatus,
    deleteOrder,
    getOrder,
    // BNPL
    getEligibleBnplProviders,
    initiateBnpl,
    // helpers
    formatCurrency,
    formatMoneyParts,
    formatDate,
    // maps
    ORDER_STATUS_LABELS,
    ORDER_STATUS_CLASSES,
    ORDER_TYPE_LABELS,
    PAYMENT_METHOD_LABELS,
    NEXT_STATUS,
    ACTIVE_STATUSES,
  }
}
