export interface AvailableDelivery {
  id: string
  orderNumber: string
  deliveryAddress: string
  deliveryFee: number | string
  estimatedTime: number | null
  createdAt: string
  commerceName: string
}

/** Cuánto lleva esperando repartidor: «recién», «hace 12 min», «hace 2 h», «hace 3 días». */
export function deliveryWaitingLabel(createdAt: string, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(createdAt).getTime()) / 60_000))
  if (minutes < 2) return 'recién'
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `hace ${hours} h`
  const days = Math.floor(hours / 24)
  return `hace ${days} ${days === 1 ? 'día' : 'días'}`
}

/** Mensaje claro cuando alguien más la tomó (409) u otra regla la rechazó. */
export function claimErrorMessage(e: any): string {
  return e?.data?.message ?? e?.message ?? 'No se pudo tomar la entrega. Intenta de nuevo.'
}
