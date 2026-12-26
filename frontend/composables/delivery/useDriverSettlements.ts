import { useApi } from '../core/useApi'

// Montos de Prisma.Decimal llegan como texto ("15.5").
export interface PendingSettlementDelivery {
  id: string
  orderNumber: string
  total: string
  amountCollected: string | null
  collectedMethod: 'CASH' | 'TRANSFER' | 'PREPAID' | null
  deliveredAt: string | null
  mismatch: boolean
}

export interface PendingSettlement {
  driverId: string
  driverName: string
  deliveriesCount: number
  cashExpected: string
  cashCount: number
  // Ganancia del repartidor por los envíos y neto = efectivo − ganancia.
  // netExpected > 0: el repartidor debe entregar; < 0: el comercio le debe.
  driverEarnings: string
  netExpected: string
  feeSharePercent: number
  transferTotal: string
  transferCount: number
  prepaidCount: number
  undeclaredCount: number
  mismatchCount: number
  oldestDeliveredAt: string | null
  deliveries: PendingSettlementDelivery[]
}

export interface SettlementRecord {
  id: string
  driverId: string
  driver?: { name: string }
  cashExpected: string
  driverEarnings?: string
  netExpected?: string
  feeSharePercent?: number
  cashReceived: string
  difference: string
  deliveriesCount: number
  note: string | null
  createdAt: string
}

/** Diferencia de una rendición: negativo = faltó efectivo. */
export function differenceLabel(difference: number): string {
  if (difference === 0) return 'Sin diferencias'
  return difference < 0 ? `Faltan $${Math.abs(difference).toFixed(2)}` : `Sobran $${difference.toFixed(2)}`
}

/** ¿Hay diferencia entre lo recibido y lo esperado (con céntimos exactos)? */
export function settlementDifference(received: number, expected: number): number {
  return Math.round((received - expected) * 100) / 100 || 0 // || 0: evita -0
}

export function useDriverSettlements() {
  const { get, post } = useApi()
  const pending = ref<PendingSettlement[]>([])
  const history = ref<SettlementRecord[]>([])
  const loading = ref(false)

  async function load() {
    loading.value = true
    try {
      const [p, h] = await Promise.all([
        get<PendingSettlement[]>('/delivery/settlements/pending'),
        get<SettlementRecord[]>('/delivery/settlements'),
      ])
      pending.value = p
      history.value = h
    } finally {
      loading.value = false
    }
  }

  async function settle(input: { driverId: string; cashReceived: number; expectedNet: number; note?: string }) {
    await post('/delivery/settlements', input)
    await load()
  }

  return { pending, history, loading, load, settle }
}
