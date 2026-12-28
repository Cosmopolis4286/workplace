import { ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { useCart } from '~/composables/catalog/useCart'
import { useToast } from '~/composables/ui/useToast'
import { reorderSummary, type ReorderResponse, type ReorderSuggestion } from '~/utils/reorder'

/** Tarjetas «Volver a pedir» de Descubrir; solo con sesión. */
export function useReorderSuggestions() {
  const { get } = useApi()
  const cart = useCart()
  const notify = useToast()
  const suggestions = ref<ReorderSuggestion[]>([])
  const reorderingId = ref<string | null>(null)

  async function load() {
    try {
      const res = await get<{ data: ReorderSuggestion[] }>('/catalog/reorder-suggestions')
      suggestions.value = res.data
    } catch {
      // Es un extra: si falla, la tira simplemente no aparece.
      suggestions.value = []
    }
  }

  /** Revalida precio y disponibilidad de hoy y llena el carrito. */
  async function reorder(s: ReorderSuggestion) {
    if (reorderingId.value) return
    reorderingId.value = s.orderId
    try {
      const res = await get<ReorderResponse>(`/catalog/orders/${s.orderId}/reorder`)
      for (const it of res.items) cart.addItem(it.product as any, it.quantity)
      const summary = reorderSummary(res)
      notify[summary.kind](summary.title, summary.detail)
      if (res.items.length) cart.openCart()
    } catch (e: any) {
      notify.error('No se pudo armar el pedido', e?.data?.message ?? e?.message ?? 'Intenta de nuevo')
    } finally {
      reorderingId.value = null
    }
  }

  return { suggestions, reorderingId, load, reorder }
}
