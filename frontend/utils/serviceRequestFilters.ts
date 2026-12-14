// Filtros de la lista de solicitudes de servicio. Hay 13 estados; antes los
// filtros solo cubrían 7 y todo lo "en curso" (programado, en camino, pausado…)
// solo se veía en «Todas». Aquí se agrupan para que ningún estado quede fuera.

export interface RequestFilter {
  value: string
  label: string
  // Estados del backend que cubre el filtro (vacío = todos).
  statuses: string[]
}

export const REQUEST_FILTERS: RequestFilter[] = [
  { value: 'ALL', label: 'Todas', statuses: [] },
  { value: 'PENDING', label: 'Pendientes', statuses: ['PENDING'] },
  { value: 'SEEN', label: 'Vistas', statuses: ['SEEN'] },
  { value: 'CONTACTED', label: 'Aceptadas', statuses: ['CONTACTED'] },
  {
    value: 'ACTIVE',
    label: 'En curso',
    statuses: ['SCHEDULED', 'PREPARING', 'ON_THE_WAY', 'IN_PROGRESS', 'PAUSED', 'AWAITING_DELIVERY'],
  },
  { value: 'REVIEW', label: 'Por confirmar', statuses: ['COMPLETION_PENDING'] },
  { value: 'CLOSED', label: 'Cerradas', statuses: ['CLOSED'] },
  { value: 'CANCELLED', label: 'Canceladas', statuses: ['CANCELLED'] },
  { value: 'REJECTED', label: 'Rechazadas', statuses: ['REJECTED'] },
]

export function filterByValue(value: string): RequestFilter {
  return REQUEST_FILTERS.find((f) => f.value === value) ?? REQUEST_FILTERS[0]
}

/** Valor del parámetro `status` del backend para un filtro ('' = sin filtrar). */
export function statusParam(value: string): string {
  return filterByValue(value).statuses.join(',')
}

/** Cuántas solicitudes cubre un filtro, a partir de los conteos por estado. */
export function filterCount(counts: Record<string, number>, value: string): number {
  const f = filterByValue(value)
  if (f.statuses.length === 0) return Object.values(counts).reduce((a, b) => a + b, 0)
  return f.statuses.reduce((sum, s) => sum + (counts[s] ?? 0), 0)
}

// Lo que sigue en cada estado, para la barra lateral (reemplaza un "flujo
// recomendado" fijo de 4 pasos que ya no describía el proceso real).
export function nextStepHint(status: string, role: 'provider' | 'client', escrowStatus?: string | null): string {
  const provider: Record<string, string> = {
    PENDING: 'Revisa la solicitud y acéptala o recházala.',
    SEEN: 'Acepta o rechaza: el cliente ya sabe que la viste.',
    CONTACTED: 'Fija el precio acordado y programa o inicia el trabajo.',
    SCHEDULED: 'Prepárate y marca cuando salgas o empieces.',
    PREPARING: 'Cuando estés listo, inicia el trabajo.',
    ON_THE_WAY: 'Al llegar, marca el trabajo en progreso.',
    IN_PROGRESS: 'Al terminar, márcalo como terminado.',
    PAUSED: 'Retómalo cuando puedas o cancélalo de común acuerdo.',
    AWAITING_DELIVERY: 'Entrega y marca el trabajo como terminado.',
    COMPLETION_PENDING: 'Esperando la confirmación del cliente (se cierra sola a las 72 h).',
  }
  const client: Record<string, string> = {
    PENDING: 'Esperando respuesta del proveedor.',
    SEEN: 'El proveedor ya la vio y pronto te responderá.',
    CONTACTED: 'Acuerda precio y fecha por el chat.',
    SCHEDULED: 'Tu servicio está programado.',
    PREPARING: 'El proveedor se está preparando.',
    ON_THE_WAY: 'El proveedor va en camino.',
    IN_PROGRESS: 'El trabajo está en progreso.',
    PAUSED: 'El trabajo está en pausa.',
    AWAITING_DELIVERY: 'Esperando la entrega.',
    COMPLETION_PENDING: 'Confirma que recibiste el servicio para cerrarlo.',
  }
  if (escrowStatus === 'PENDING_FUNDS' && role === 'client') return 'Paga la garantía para que el trabajo pueda empezar.'
  return (role === 'provider' ? provider : client)[status] ?? ''
}
