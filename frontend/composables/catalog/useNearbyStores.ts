import { ref, watch, type Ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import type { NearbyStore } from '~/utils/nearbyStores'

/**
 * Tira «Tiendas cerca» de Descubrir. `located` es false cuando el comprador no
 * guardó su ubicación (o no tiene sesión): entonces no hay distancias y la tira
 * se muestra igual, con un aviso para guardarla.
 */
export function useNearbyStores(sector: Ref<string>) {
  const { get } = useApi()
  const stores = ref<NearbyStore[]>([])
  const located = ref(false)
  const loading = ref(false)

  let latest = 0
  async function load() {
    const mine = ++latest
    loading.value = true
    try {
      const params = new URLSearchParams({ limit: '8' })
      if (sector.value) params.set('sector', sector.value)
      const res = await get<{ located: boolean; data: NearbyStore[] }>(`/catalog/nearby-commerces?${params}`)
      if (mine !== latest) return // llegó una respuesta más nueva (cambio de ramo)
      stores.value = res.data
      located.value = res.located
    } catch {
      // La tira es un extra: si falla, simplemente no aparece.
      if (mine === latest) stores.value = []
    } finally {
      if (mine === latest) loading.value = false
    }
  }

  watch(sector, load, { immediate: true })
  return { stores, located, loading, load }
}
