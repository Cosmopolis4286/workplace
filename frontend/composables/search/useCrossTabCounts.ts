import type { SearchTabKey } from '~/composables/search/useGlobalSearch'

export type CrossTabCounts = Partial<Record<SearchTabKey, number>>

/**
 * Cuántos resultados tiene la búsqueda actual en cada pestaña (productos,
 * servicios, empleos). Es independiente del buscador del header para no pisar
 * sus sugerencias. Best-effort: si falla, simplemente no hay aviso.
 */
export function useCrossTabCounts() {
  const counts = ref<CrossTabCounts>({})
  let controller: AbortController | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let lastTerm = ''

  function reset() {
    counts.value = {}
    lastTerm = ''
    controller?.abort()
    if (timer) clearTimeout(timer)
  }

  function request(term: string) {
    const trimmed = term.trim()
    if (timer) clearTimeout(timer)
    if (trimmed.length < 2) {
      reset()
      return
    }
    if (trimmed !== lastTerm) counts.value = {} // no mostrar cifras de la búsqueda anterior
    timer = setTimeout(async () => {
      lastTerm = trimmed
      controller?.abort()
      controller = new AbortController()
      try {
        const { get } = useApi()
        const res = await get<{ counts: { tab: SearchTabKey; total: number }[] }>(
          `/search/suggest?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal },
        )
        if (trimmed !== lastTerm) return
        counts.value = Object.fromEntries((res.counts ?? []).map(c => [c.tab, c.total]))
      } catch {
        // no crítico
      }
    }, 450)
  }

  return { counts, request, reset }
}
