import { ref } from 'vue'
import { useApi } from '../core/useApi'
import { getApiErrorMessage } from '../core/useApiErrors'
import type {
  ClaimReason, ColdStage, LotStatus, LotOrderStatus, Presentation,
} from '../../utils/preorderLots'

// ─── Tipos (forma de las respuestas de /preorder-lots) ───────────────────────

export interface LotProduct {
  id: string
  name: string
  presentation: Presentation
  pricePerKg: number
  currencyCode: string
  minOrderKg: number
}

export interface LotReading {
  id: string
  stage: ColdStage
  tempC: number
  outOfRange: boolean
  note: string | null
  photoUrl: string | null
  recordedAt: string
}

export interface LotOrderItem {
  id: string
  productId: string
  name: string
  presentation: Presentation
  currencyCode: string
  requestedKg: number
  finalKg: number | null
  unitPrice: number
}

export interface Claim {
  id: string
  reason: ClaimReason
  description: string
  status: 'OPEN' | 'RESOLVED' | 'REJECTED'
  resolution: string | null
  createdAt: string
}

export interface LotOrder {
  id: string
  lotId: string
  // null = reservó sin cuenta (por enlace): se le contacta por su teléfono.
  buyerId: string | null
  isGuest?: boolean
  status: LotOrderStatus
  notes: string | null
  depositConfirmed: boolean
  items: LotOrderItem[]
  total: number
  depositDue: number
  createdAt: string
  buyer?: { id: string | null; firstName: string; lastName: string; phone?: string | null }
  claims?: Claim[]
}

export interface Lot {
  id: string
  title: string
  description: string | null
  origin: string
  pickupPoint: string | null
  cutoffAt: string
  deliveryAt: string
  minKg: number
  maxKg: number | null
  reservedKg: number
  depositPct: number
  requiresColdChain: boolean
  maxTempC: number | null
  status: LotStatus
  cancelReason: string | null
  departedAt: string | null
  arrivedAt: string | null
  organizer: { id: string; firstName: string; lastName: string }
  products: LotProduct[]
  myOrderStatus?: LotOrderStatus | null
  readings?: LotReading[]
  myOrder?: LotOrder | null
  orders?: LotOrder[]
}

export interface MyOrder extends LotOrder {
  lot: Lot
}

export interface CreateLotPayload {
  title: string
  description?: string
  origin: string
  pickupPoint?: string
  cutoffAt: string
  deliveryAt: string
  minKg: number
  maxKg?: number
  depositPct?: number
  requiresColdChain?: boolean
  maxTempC?: number
  products: { name: string; presentation?: Presentation; pricePerKg: number; currencyCode?: string; minOrderKg?: number }[]
}

export type LotAction = 'confirm' | 'depart' | 'arrive' | 'deliver'

/**
 * Preventa por lotes. Las acciones lanzan el error del servidor (ya
 * traducido en `getApiErrorMessage`) para que la pantalla lo muestre donde
 * corresponda; las listas, en cambio, guardan el error en `error`.
 */
export function usePreorderLots() {
  const { get, post, put } = useApi()

  const open = ref<Lot[]>([])
  const mine = ref<Lot[]>([])
  const myOrders = ref<MyOrder[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function guard<T>(fn: () => Promise<T>, fallback: string): Promise<T | null> {
    loading.value = true
    error.value = null
    try {
      return await fn()
    } catch (e) {
      error.value = getApiErrorMessage(e, fallback)
      return null
    } finally {
      loading.value = false
    }
  }

  async function loadOpen() {
    const res = await guard(() => get<{ data: Lot[] }>('/preorder-lots'), 'No se pudieron cargar los lotes')
    if (res) open.value = res.data
  }

  async function loadMine() {
    const res = await guard(() => get<{ data: Lot[] }>('/preorder-lots/manage/mine'), 'No se pudieron cargar tus lotes')
    if (res) mine.value = res.data
  }

  async function loadMyOrders() {
    const res = await guard(() => get<{ data: MyOrder[] }>('/preorder-lots/my-orders'), 'No se pudieron cargar tus reservas')
    if (res) myOrders.value = res.data
  }

  const getLot = (id: string) => get<Lot>(`/preorder-lots/${id}`)

  const reserve = (lotId: string, items: { productId: string; kg: number }[], notes?: string) =>
    post<LotOrder>(`/preorder-lots/${lotId}/reserve`, { items, notes })

  const cancelOrder = (orderId: string) => post(`/preorder-lots/orders/${orderId}/cancel`, {})

  const createClaim = (orderId: string, payload: { reason: ClaimReason; description: string }) =>
    post<Claim>(`/preorder-lots/orders/${orderId}/claims`, payload)

  const createLot = (payload: CreateLotPayload) => post<Lot>('/preorder-lots/manage', payload)

  const runAction = (lotId: string, action: LotAction) =>
    post<Lot>(`/preorder-lots/manage/${lotId}/${action}`, {})

  const cancelLot = (lotId: string, reason: string) =>
    post<Lot>(`/preorder-lots/manage/${lotId}/cancel`, { reason })

  const reschedule = (lotId: string, deliveryAt: string) =>
    put<Lot>(`/preorder-lots/manage/${lotId}/delivery-date`, { deliveryAt })

  const addReading = (lotId: string, payload: { stage: ColdStage; tempC: number; note?: string }) =>
    post<LotReading>(`/preorder-lots/manage/${lotId}/readings`, payload)

  const adjustOrder = (orderId: string, items: { productId: string; kg: number }[]) =>
    put<LotOrder>(`/preorder-lots/manage/orders/${orderId}/adjust`, { items })

  const setDeposit = (orderId: string, confirmed: boolean) =>
    put(`/preorder-lots/manage/orders/${orderId}/deposit`, { confirmed })

  const resolveClaim = (claimId: string, accepted: boolean, resolution: string) =>
    put(`/preorder-lots/manage/claims/${claimId}`, { accepted, resolution })

  return {
    open, mine, myOrders, loading, error,
    loadOpen, loadMine, loadMyOrders, getLot,
    reserve, cancelOrder, createClaim,
    createLot, runAction, cancelLot, reschedule, addReading,
    adjustOrder, setDeposit, resolveClaim,
  }
}
