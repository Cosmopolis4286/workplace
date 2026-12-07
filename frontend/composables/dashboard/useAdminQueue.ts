import { ref } from 'vue'
import { useApi } from '../core/useApi'
import { getApiErrorMessage } from '../core/useApiErrors'

export interface AdminQueueItem {
  key: string
  label: string
  hint: string
  count: number
  oldestAt: string | null
  to: string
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

// Cola de trabajo del equipo de administración (GET /admin-queue).
export function useAdminQueue() {
  const { get } = useApi()
  const items = ref<AdminQueueItem[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function load() {
    loading.value = true
    error.value = null
    try {
      items.value = await get<AdminQueueItem[]>('/admin-queue')
    } catch (e) {
      error.value = getApiErrorMessage(e, 'No se pudo cargar la cola de pendientes')
    } finally {
      loading.value = false
    }
  }

  return { items, loading, error, load }
}
