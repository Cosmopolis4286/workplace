import { ref } from 'vue'
import { useApi } from '../core/useApi'

export type NotificationChannel = 'push' | 'email' | 'telegram'
export type NotificationKind =
  | 'ORDER' | 'DELIVERY' | 'INVENTORY' | 'APPOINTMENT' | 'EXPENSE' | 'REVIEW' | 'SERVICE_REQUEST' | 'SYSTEM' | 'ACTIVITY'

export interface NotificationPreferences {
  channels: Record<NotificationChannel, boolean>
  muted: NotificationKind[]
  status: { telegramAvailable: boolean; telegramLinked: boolean; emailVerified: boolean; pushDevices: number }
  // Tipos que el backend nunca silencia (avisos de la cuenta).
  unmutable: NotificationKind[]
}

/** Lista nueva de silenciados al activar/desactivar un tipo. Pura, sin red. */
export function toggleMuted(muted: NotificationKind[], kind: NotificationKind, enabled: boolean): NotificationKind[] {
  const set = new Set(muted)
  if (enabled) set.delete(kind)
  else set.add(kind)
  return [...set]
}

export function useNotificationPreferences() {
  const { get, patch } = useApi()
  const prefs = ref<NotificationPreferences | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function load() {
    loading.value = true
    error.value = null
    try {
      prefs.value = await get<NotificationPreferences>('/notifications/preferences')
    } catch (e: any) {
      error.value = e?.message ?? 'No se pudieron cargar tus preferencias de avisos'
    } finally {
      loading.value = false
    }
  }

  /** Aplica el cambio al instante y lo revierte si el servidor lo rechaza. */
  async function update(change: { channels?: Partial<Record<NotificationChannel, boolean>>; muted?: NotificationKind[] }) {
    const before = prefs.value
    if (before) {
      prefs.value = {
        ...before,
        channels: { ...before.channels, ...(change.channels ?? {}) },
        muted: change.muted ?? before.muted,
      }
    }
    error.value = null
    try {
      prefs.value = await patch<NotificationPreferences>('/notifications/preferences', change)
      return true
    } catch (e: any) {
      prefs.value = before
      error.value = e?.message ?? 'No se pudo guardar el cambio'
      return false
    }
  }

  return { prefs, loading, error, load, update }
}
