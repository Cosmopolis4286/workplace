import { ref } from 'vue'
import { useApi } from '../core/useApi'
import { getApiErrorMessage } from '../core/useApiErrors'

export type WorkQueueSeverity = 'ok' | 'late' | 'overdue'

export interface WorkQueueItem {
  key: string
  label: string
  hint: string
  count: number
  oldestAt: string | null
  to: string
  /** Si el backend la manda manda él (cada tipo de pendiente tiene su reloj). */
  severity?: 'normal' | 'late' | 'overdue'
  /** false = oldestAt no es "desde cuándo espera" (citas, vencimientos). */
  waiting?: boolean
  /** Indicador que sustituye al conteo (no es un pendiente). */
  metric?: string
}

export type WorkQueueSource = 'admin-queue' | 'today'

/** Severidad efectiva: la del backend si viene; si no, por días de espera. */
export function itemSeverity(item: WorkQueueItem, now = Date.now()): WorkQueueSeverity {
  if (!item.count) return 'ok'
  if (item.severity) return item.severity === 'normal' ? 'ok' : item.severity
  return waitingSeverity(item.oldestAt, now)
}

/** Antigüedad legible del pendiente más viejo: "hace 3 días", "hoy". */
export function waitingLabel(oldestAt: string | null, now = Date.now()): string {
  if (!oldestAt) return ''
  const days = Math.floor((now - new Date(oldestAt).getTime()) / 86_400_000)
  if (days <= 0) return 'desde hoy'
  if (days === 1) return 'desde ayer'
  return `hace ${days} días`
}

/** Urgencia por antigüedad: más de 3 días esperando ya es retraso. */
export function waitingSeverity(oldestAt: string | null, now = Date.now()): 'ok' | 'late' | 'overdue' {
  if (!oldestAt) return 'ok'
  const days = (now - new Date(oldestAt).getTime()) / 86_400_000
  if (days >= 7) return 'overdue'
  if (days >= 3) return 'late'
  return 'ok'
}

// Cola de trabajo: pendientes de revisión del equipo de administración
// (GET /admin-queue) o "qué hacer hoy" de un vendedor (GET /today).
export function useWorkQueue(source: WorkQueueSource) {
  const { get } = useApi()
  const items = ref<WorkQueueItem[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function load() {
    loading.value = true
    error.value = null
    try {
      items.value = await get<WorkQueueItem[]>(`/${source}`)
    } catch (e) {
      error.value = getApiErrorMessage(e, 'No se pudo cargar tus pendientes')
    } finally {
      loading.value = false
    }
  }

  return { items, loading, error, load }
}
