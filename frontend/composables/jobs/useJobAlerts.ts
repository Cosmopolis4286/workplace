import { ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import type { JobAlertRow } from '~/utils/jobAlerts'

/** Alertas de empleo de la persona: listar, guardar y quitar («avísame cuando haya»). */
export function useJobAlerts() {
  const api = useApi()
  const alerts = ref<JobAlertRow[]>([])
  const max = ref(5)
  const loading = ref(false)
  const saving = ref(false)
  const error = ref('')

  async function load() {
    loading.value = true
    try {
      const res = await api.get<{ data: JobAlertRow[]; max: number }>('/jobs/alerts/mine')
      alerts.value = res.data
      max.value = res.max
    } catch { /* es un extra: sin lista, la pantalla sigue funcionando */ } finally {
      loading.value = false
    }
  }

  /** true si quedó guardada. */
  async function save(query: string): Promise<boolean> {
    if (saving.value) return false
    saving.value = true
    error.value = ''
    try {
      await api.post('/jobs/alerts', { query })
      await load()
      return true
    } catch (e: unknown) {
      error.value = getApiErrorMessage(e, 'No se pudo guardar la alerta. Intenta de nuevo.')
      return false
    } finally {
      saving.value = false
    }
  }

  async function remove(a: JobAlertRow): Promise<boolean> {
    error.value = ''
    try {
      await api.del(`/jobs/alerts/${a.id}`)
      alerts.value = alerts.value.filter(x => x.id !== a.id)
      return true
    } catch (e: unknown) {
      error.value = getApiErrorMessage(e, 'No se pudo quitar la alerta.')
      return false
    }
  }

  return { alerts, max, loading, saving, error, load, save, remove }
}
