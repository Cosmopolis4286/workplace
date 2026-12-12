<template>
  <section v-if="loading || rows.length" class="mb-4" aria-label="Otras tiendas que lo venden">
    <h3 class="text-xs font-bold uppercase tracking-wide text-gray-500 mb-2">Otras tiendas que lo venden</h3>

    <div v-if="loading" class="space-y-2" aria-hidden="true">
      <div v-for="n in 2" :key="n" class="h-14 rounded-xl bg-gray-100 animate-pulse" />
    </div>

    <ul v-else class="space-y-2">
      <li v-for="row in rows" :key="row.offer.productId">
        <component
          :is="row.offer.commerce.slug ? NuxtLink : 'div'"
          :to="row.offer.commerce.slug ? `/loja/${row.offer.commerce.slug}` : undefined"
          class="flex items-center gap-3 rounded-xl border border-gray-100 px-3 py-2 transition-colors"
          :class="[
            row.offer.commerce.slug ? 'hover:border-red-200 hover:bg-red-50/40' : '',
            row.status?.open === false ? 'opacity-70' : '',
          ]"
          @click="row.offer.commerce.slug && $emit('close')"
        >
          <div class="min-w-0 flex-1">
            <p class="flex items-center gap-1.5 text-sm font-semibold text-gray-900">
              <span class="truncate">{{ row.offer.commerce.name }}</span>
              <span v-if="row.cheapest" class="flex-shrink-0 rounded-full bg-green-100 px-1.5 py-0.5 text-[10px] font-bold text-green-800">Más barato</span>
              <span v-if="row.fastest" class="flex-shrink-0 rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800">Más rápido</span>
            </p>
            <p class="truncate text-[11px] text-gray-500">
              <span v-if="row.status" :class="row.status.open ? 'text-green-700 font-semibold' : ''">{{ row.status.label }}</span>
              <span v-if="row.status && (row.delivery || row.offer.commerce.city)"> · </span>
              <span v-if="row.delivery">{{ row.delivery }}</span>
              <span v-else-if="row.offer.commerce.city">{{ row.offer.commerce.city }}</span>
            </p>
          </div>
          <span class="flex-shrink-0 text-base font-black text-red-600">${{ formatPrice(row.offer.price) }}</span>
        </component>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { buildOfferRows, type StoreOffer } from '~/utils/storeOffers'

// Mismo producto (nombre, marca y unidad) en otras tiendas, de la más barata a
// la más cara. No aparece si no hay otras tiendas o el producto no es de mercado.
const props = defineProps<{ productId: string }>()
defineEmits<{ close: [] }>()

const NuxtLink = resolveComponent('NuxtLink')
const { get } = useApi()
const offers = ref<StoreOffer[]>([])
const loading = ref(false)
let requestId = 0

function formatPrice(price: number): string {
  return new Intl.NumberFormat('es-CO', { minimumFractionDigits: 0 }).format(price)
}

const rows = computed(() => buildOfferRows(offers.value, n => `$${formatPrice(n)}`))

watch(() => props.productId, async (id) => {
  const mine = ++requestId
  offers.value = []
  if (!id) return
  loading.value = true
  try {
    const res = await get<{ data: StoreOffer[] }>(`/catalog/products/${id}/offers`)
    if (mine === requestId) offers.value = res.data ?? []
  }
  catch {
    // Es información extra: si falla, el detalle se muestra sin la lista.
    if (mine === requestId) offers.value = []
  }
  finally {
    if (mine === requestId) loading.value = false
  }
}, { immediate: true })
</script>
