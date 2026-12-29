export type PlaceCategory =
  | 'PHARMACY'
  | 'HEALTH'
  | 'EMERGENCY'
  | 'GOVERNMENT'
  | 'UTILITY'
  | 'TRANSPORT'
  | 'BANK'
  | 'OTHER'

export type ReportReason = 'WRONG_PHONE' | 'CLOSED' | 'WRONG_ADDRESS' | 'WRONG_HOURS' | 'OTHER'

export const PLACE_REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: 'WRONG_PHONE', label: 'El teléfono no funciona o es otro' },
  { value: 'CLOSED', label: 'Ya cerró o no existe' },
  { value: 'WRONG_ADDRESS', label: 'La dirección está mal' },
  { value: 'WRONG_HOURS', label: 'El horario cambió' },
  { value: 'OTHER', label: 'Otro problema' },
]

export function reportReasonLabel(r: ReportReason): string {
  return PLACE_REPORT_REASONS.find((x) => x.value === r)?.label ?? r
}

export interface UsefulPlaceReport {
  id: string
  reason: ReportReason
  comment: string | null
  createdAt: string
}

export interface UsefulPlace {
  id: string
  name: string
  category: PlaceCategory
  phone: string | null
  whatsapp: string | null
  address: string | null
  area: string | null
  hours: string | null
  notes: string | null
  onDutyUntil: string | null
  isActive: boolean
  sortOrder: number
  onDuty: boolean
  /** Última vez que el equipo confirmó el dato; null = nunca verificado. */
  lastVerifiedAt: string | null
  /** Nunca verificado o verificado hace más del plazo de su categoría. */
  stale: boolean
  /** Solo en la lista del equipo. */
  openReportsCount?: number
  openReports?: UsefulPlaceReport[]
}

export const PLACE_CATEGORIES: { value: PlaceCategory; label: string; emoji: string }[] = [
  { value: 'PHARMACY', label: 'Farmacias', emoji: '💊' },
  { value: 'HEALTH', label: 'Salud', emoji: '🏥' },
  { value: 'EMERGENCY', label: 'Emergencias', emoji: '🚨' },
  { value: 'GOVERNMENT', label: 'Oficinas', emoji: '🏛️' },
  { value: 'UTILITY', label: 'Servicios', emoji: '💡' },
  { value: 'TRANSPORT', label: 'Transporte', emoji: '🚌' },
  { value: 'BANK', label: 'Bancos', emoji: '🏦' },
  { value: 'OTHER', label: 'Otros', emoji: '📍' },
]

export function categoryLabel(c: PlaceCategory): string {
  const found = PLACE_CATEGORIES.find((x) => x.value === c)
  return found ? `${found.emoji} ${found.label}` : c
}

/** Enlace para llamar: solo dígitos y «+» (los espacios y guiones sobran). */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}

/** WhatsApp de un móvil venezolano (0412…, +58 412…, 58412…); null si no se reconoce. */
export function whatsappHref(phone: string): string | null {
  let digits = phone.replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.startsWith('0') && digits.length === 11) digits = `58${digits.slice(1)}`
  else if (/^4\d{9}$/.test(digits)) digits = `58${digits}`
  return /^584\d{9}$/.test(digits) ? `https://wa.me/${digits}` : null
}

/** «De turno hasta el 28/12 8:00 a. m.» en hora de Caracas. */
export function onDutyLabel(until: string | null): string {
  if (!until) return 'De turno'
  const fmt = new Intl.DateTimeFormat('es-VE', {
    timeZone: 'America/Caracas',
    day: '2-digit',
    month: '2-digit',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(until))
  return `De turno hasta el ${fmt}`
}

// Caracas es UTC-4 todo el año (sin horario de verano).
const CARACAS_MS = 4 * 60 * 60 * 1000

/** Valor de un campo datetime-local («2026-12-28T08:00», hora de Caracas) a ISO UTC; null si vacío. */
export function caracasInputToIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null
  const ms = new Date(`${value}:00Z`).getTime()
  return Number.isNaN(ms) ? null : new Date(ms + CARACAS_MS).toISOString()
}

/** ISO UTC al valor de un datetime-local en hora de Caracas. */
export function isoToCaracasInput(iso: string | null): string {
  return iso ? new Date(new Date(iso).getTime() - CARACAS_MS).toISOString().slice(0, 16) : ''
}

/** «Verificado hace 3 semanas» / «Sin verificar», para mostrar junto al dato. */
export function verifiedLabel(iso: string | null, now = Date.now()): string {
  if (!iso) return 'Sin verificar'
  const days = Math.floor((now - new Date(iso).getTime()) / 86400000)
  if (days < 1) return 'Verificado hoy'
  if (days < 7) return `Verificado hace ${days} ${days === 1 ? 'día' : 'días'}`
  if (days < 60) {
    const w = Math.floor(days / 7)
    return `Verificado hace ${w} ${w === 1 ? 'semana' : 'semanas'}`
  }
  const m = Math.floor(days / 30)
  return `Verificado hace ${m} meses`
}
