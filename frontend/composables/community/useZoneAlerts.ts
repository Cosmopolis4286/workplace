import { ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import type { ZoneAlertRow } from '~/utils/zoneAlerts'

/** Alertas de zona de Nexo de la persona: listar, guardar y quitar. */
export function useZoneAlerts() {
  const api = useApi()
  const alerts = ref<ZoneAlertRow[]>([])
  const max = ref(5)
  const saving = ref(false)
  const error = ref('')

  async function load() {
    try {
      const res = await api.get<{ data: ZoneAlertRow[]; max: number }>('/community/alerts')
      alerts.value = res.data
      max.value = res.max
    } catch { /* es un extra: sin lista, Nexo sigue funcionando */ }
  }

  async function save(query: string, municipality: string, parish = ''): Promise<boolean> {
    if (saving.value) return false
    saving.value = true
    error.value = ''
    try {
      await api.post('/community/alerts', { query, municipality, ...(parish.trim() ? { parish: parish.trim() } : {}) })
      await load()
      return true
    } catch (e: unknown) {
      error.value = getApiErrorMessage(e, 'No se pudo guardar la alerta. Intenta de nuevo.')
      return false
    } finally {
      saving.value = false
    }
  }

  async function remove(a: ZoneAlertRow): Promise<void> {
    error.value = ''
    try {
      await api.del(`/community/alerts/${a.id}`)
      alerts.value = alerts.value.filter(x => x.id !== a.id)
    } catch (e: unknown) {
      error.value = getApiErrorMessage(e, 'No se pudo quitar la alerta.')
    }
  }

  return { alerts, max, saving, error, load, save, remove }
}
