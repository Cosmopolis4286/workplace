import { watch, onUnmounted, type Ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { unmetSearchToReport } from '~/utils/unmetSearch'

/**
 * Avisa (anónimo) que una búsqueda de productos no dio resultados, para la
 * demanda de Oportunidades. Espera a que la persona deje de escribir y se
 * mantenga sin resultados, y manda cada texto una sola vez por visita.
 */
export function useUnmetSearchReport(src: {
  term: Ref<string>
  total: Ref<number>
  loading: Ref<boolean>
  filterCount: Ref<number>
  favoritesOnly: Ref<boolean>
  active: Ref<boolean>
}, waitMs = 2500) {
  const { post } = useApi()
  const sent = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | null = null

  function clear() {
    if (timer) { clearTimeout(timer); timer = null }
  }

  watch(
    () => [src.term.value, src.total.value, src.loading.value, src.filterCount.value, src.favoritesOnly.value, src.active.value] as const,
    () => {
      clear()
      if (!src.active.value) return
      const text = unmetSearchToReport({
        term: src.term.value,
        total: src.total.value,
        loading: src.loading.value,
        filterCount: src.filterCount.value,
        favoritesOnly: src.favoritesOnly.value,
        alreadySent: sent,
      })
      if (!text) return
      timer = setTimeout(() => {
        sent.add(text.toLowerCase())
        // Es una señal estadística: si falla, no pasa nada.
        post('/catalog/unmet-search', { query: text }).catch(() => {})
      }, waitMs)
    },
  )

  onUnmounted(clear)
}
