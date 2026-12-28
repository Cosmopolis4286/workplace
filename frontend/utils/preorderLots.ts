// Helpers puros de la preventa por lotes: etiquetas, colores y cuentas que la
// pantalla necesita. Sin red ni estado, para probarlos sin navegador.

export type LotStatus = 'OPEN' | 'CONFIRMED' | 'IN_TRANSIT' | 'ARRIVED' | 'DELIVERED' | 'CANCELLED'
export type LotOrderStatus = 'RESERVED' | 'CONFIRMED' | 'ADJUSTED' | 'RESCHEDULED' | 'DELIVERED' | 'CANCELLED'
export type Presentation = 'WHOLE' | 'SHELL_ON' | 'PEELED' | 'FILLET' | 'OTHER'
export type ColdStage = 'ORIGIN' | 'LOADED' | 'TRANSIT' | 'ARRIVAL'
export type ClaimReason = 'TEMPERATURE' | 'WEIGHT' | 'SPOILED' | 'SIZE' | 'OTHER'

export const LOT_STATUS_LABEL: Record<LotStatus, string> = {
  OPEN: 'Abierto',
  CONFIRMED: 'Confirmado',
  IN_TRANSIT: 'En camino',
  ARRIVED: 'Llegó',
  DELIVERED: 'Entregado',
  CANCELLED: 'Cancelado',
}

export const ORDER_STATUS_LABEL: Record<LotOrderStatus, string> = {
  RESERVED: 'Reservado',
  CONFIRMED: 'Confirmado',
  ADJUSTED: 'Ajustado',
  RESCHEDULED: 'Reprogramado',
  DELIVERED: 'Entregado',
  CANCELLED: 'Cancelado',
}

export const PRESENTATION_LABEL: Record<Presentation, string> = {
  WHOLE: 'Entero',
  SHELL_ON: 'Con concha',
  PEELED: 'Pelado',
  FILLET: 'Fileteado',
  OTHER: 'Otra',
}

export const STAGE_LABEL: Record<ColdStage, string> = {
  ORIGIN: 'En origen',
  LOADED: 'Al cargar',
  TRANSIT: 'En camino',
  ARRIVAL: 'A la llegada',
}

export const CLAIM_REASON_LABEL: Record<ClaimReason, string> = {
  TEMPERATURE: 'Llegó tibio o descongelado',
  WEIGHT: 'Faltó peso',
  SPOILED: 'Producto dañado',
  SIZE: 'Tamaño distinto al ofrecido',
  OTHER: 'Otro motivo',
}

/** Clases de color (badge) por estado; los pedidos y lotes comparten paleta. */
export function statusTone(status: LotStatus | LotOrderStatus): string {
  switch (status) {
    case 'OPEN':
    case 'RESERVED':
      return 'bg-blue-50 text-blue-700'
    case 'CONFIRMED':
    case 'DELIVERED':
      return 'bg-green-50 text-green-700'
    case 'IN_TRANSIT':
    case 'ARRIVED':
      return 'bg-indigo-50 text-indigo-700'
    case 'ADJUSTED':
    case 'RESCHEDULED':
      return 'bg-amber-50 text-amber-700'
    default:
      return 'bg-gray-100 text-gray-600'
  }
}

/** % de lo que falta/lleva para el mínimo, entre 0 y 100. */
export function minProgressPct(reservedKg: number, minKg: number): number {
  if (!(minKg > 0)) return 0
  return Math.max(0, Math.min(100, Math.round((reservedKg / minKg) * 100)))
}

/** Kilos que faltan para el mínimo (0 si ya se alcanzó). */
export function kgToMin(reservedKg: number, minKg: number): number {
  return Math.max(0, Math.round((minKg - reservedKg) * 1000) / 1000)
}

/** Texto del tiempo que queda hasta el corte: «3 d 4 h», «5 h», «Cerrado». */
export function cutoffCountdown(cutoffAt: string | Date, now: Date = new Date()): string {
  const ms = new Date(cutoffAt).getTime() - now.getTime()
  if (!(ms > 0)) return 'Cerrado'
  const hours = Math.floor(ms / 3_600_000)
  const days = Math.floor(hours / 24)
  if (days >= 1) return `${days} d ${hours % 24} h`
  if (hours >= 1) return `${hours} h`
  return `${Math.max(1, Math.floor(ms / 60_000))} min`
}

export function formatKg(kg: number): string {
  return `${kg.toLocaleString('es-VE', { maximumFractionDigits: 3 })} kg`
}

interface PricedLine { kg: number; unitPrice: number }

/** Total de líneas en la moneda del lote, redondeado a centavos. */
export function linesTotal(lines: PricedLine[]): number {
  const cents = lines.reduce((n, l) => n + Math.round(l.kg * l.unitPrice * 100), 0)
  return cents / 100
}

/** Adelanto que se paga directo al organizador. */
export function depositOf(total: number, depositPct: number): number {
  return Math.round(total * depositPct) / 100
}

/** ¿Alguna lectura de temperatura se pasó del máximo? */
export function hasColdAlert(readings: { outOfRange: boolean }[]): boolean {
  return readings.some(r => r.outOfRange)
}

/** Acciones que el organizador puede hacer según el estado del lote. */
export function organizerActions(status: LotStatus): ('confirm' | 'depart' | 'arrive' | 'deliver' | 'cancel' | 'reschedule' | 'reading')[] {
  switch (status) {
    case 'OPEN':
      return ['confirm', 'cancel']
    case 'CONFIRMED':
      return ['reading', 'depart', 'reschedule', 'cancel']
    case 'IN_TRANSIT':
      return ['reading', 'arrive', 'reschedule', 'cancel']
    case 'ARRIVED':
      return ['reading', 'deliver']
    default:
      return []
  }
}
