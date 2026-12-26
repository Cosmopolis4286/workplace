<template>
  <NuxtLayout :name="layout">
    <div class="max-w-5xl mx-auto px-4 py-6">
      <header class="mb-5">
        <h1 class="text-2xl sm:text-3xl font-black text-gray-900">Comida cerca de ti 🍲</h1>
        <p class="text-sm text-gray-500 mt-1">
          Vendedores de comida preparada de la zona. Si el local no tiene repartidor, WorkPlace le consigue uno y la tarifa ya va incluida.
        </p>
      </header>

      <input
        v-model="search" type="search" placeholder="Busca un plato o un local…" aria-label="Buscar comida"
        class="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none focus:border-workplace-red mb-3"
        @input="onSearchInput"
      />

      <div v-if="localities.length" class="flex flex-wrap gap-2 mb-5" role="group" aria-label="Localidad">
        <button
          class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
          :class="!locality ? 'bg-workplace-red text-white border-workplace-red' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'"
          @click="setLocality('')"
        >Todas</button>
        <button
          v-for="l in localities" :key="l.name"
          class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
          :class="locality === l.name ? 'bg-workplace-red text-white border-workplace-red' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'"
          :aria-pressed="locality === l.name"
          @click="setLocality(l.name)"
        >{{ l.name }}</button>
      </div>

      <div v-if="error" class="rounded-xl bg-amber-50 border border-amber-100 p-4 text-sm text-amber-800 mb-4">
        No pudimos cargar los locales. Revisa tu conexión.
        <button class="underline font-semibold ml-1" @click="reload">Reintentar</button>
      </div>

      <div v-if="loading && !items.length" class="grid sm:grid-cols-2 gap-3" aria-busy="true">
        <div v-for="n in 4" :key="n" class="h-28 rounded-2xl bg-gray-100 animate-pulse" />
      </div>

      <p v-else-if="!loading && !items.length && !error" class="rounded-2xl bg-white border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
        Todavía no hay locales de comida{{ locality ? ` en ${locality}` : '' }}. ¿Vendes comida? Publica tu menú y aparece aquí.
      </p>

      <ul v-if="sorted.length" class="grid sm:grid-cols-2 gap-3">
        <li v-for="b in sorted" :key="b.id">
          <NuxtLink :to="`/loja/${b.slug}`" class="flex gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm hover:shadow-md transition-shadow h-full">
            <div class="h-14 w-14 flex-shrink-0 overflow-hidden rounded-xl bg-orange-50 flex items-center justify-center text-lg font-black text-orange-600">
              <img v-if="b.storeLogo" :src="assetSrc(b.storeLogo)" :alt="b.name" class="h-full w-full object-cover" loading="lazy" />
              <span v-else>{{ b.name.charAt(0).toUpperCase() }}</span>
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <h2 class="font-bold text-gray-900 truncate">{{ b.name }}</h2>
                <span v-if="b.openNow === true" class="flex-shrink-0 rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-semibold text-green-700">Abierto</span>
                <span v-else-if="b.openNow === false" class="flex-shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-500">Cerrado</span>
              </div>
              <p class="text-xs text-gray-500 truncate">{{ [b.type, placeLabel(b)].filter(Boolean).join(' · ') }}</p>
              <p v-if="deliveryLine(b.delivery, money)" class="mt-1 text-xs font-medium text-gray-700">
                {{ deliveryLine(b.delivery, money) }}<template v-if="etaLabel(b.delivery)"> · {{ etaLabel(b.delivery) }}</template>
              </p>
              <p v-if="b.delivery.mode !== 'NONE' && b.delivery.pickup" class="text-[11px] text-gray-400">También puedes retirar en el local</p>
              <p class="mt-1 text-[11px] text-gray-400">
                <span v-if="b.avgRating">★ {{ b.avgRating.toFixed(1) }} ({{ b.reviewsCount }}) · </span>{{ b.productCount }} {{ b.productCount === 1 ? 'plato' : 'productos' }}
              </p>
            </div>
          </NuxtLink>
        </li>
      </ul>

      <div v-if="page < totalPages" class="mt-5 text-center">
        <button class="rounded-xl bg-white border border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50" :disabled="loading" @click="loadMore">
          {{ loading ? 'Cargando…' : 'Ver más' }}
        </button>
      </div>

      <aside v-if="!isAuthenticated" class="mt-8 rounded-2xl bg-gradient-to-r from-orange-50 to-red-50 border border-orange-100 p-5">
        <h2 class="font-bold text-gray-900">¿Vendes comida preparada?</h2>
        <p class="text-sm text-gray-600 mt-1">Publica tu menú gratis, recibe pedidos y, si no tienes repartidor, pídelo desde la app: lo toma un repartidor de la zona.</p>
        <NuxtLink to="/register" class="inline-block mt-3 rounded-xl bg-workplace-red px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-700">Registrar mi local</NuxtLink>
      </aside>
    </div>
  </NuxtLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { useAuth } from '~/composables/auth/useAuth'
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import { deliveryLine, etaLabel, openFirst, type DeliveryOffer } from '~/utils/foodNetwork'

definePageMeta({ layout: false })
useHead({
  title: 'Comida cerca de ti · WorkPlace',
  meta: [{ name: 'description', content: 'Locales de comida preparada de tu zona, con reparto de WorkPlace cuando el local no tiene repartidor.' }],
})

interface FoodPlace {
  id: string; name: string; slug: string; type: string | null
  city: string | null; municipality: string | null; parish: string | null
  avgRating: number | null; reviewsCount: number; storeLogo: string | null; productCount: number
  openNow: boolean | null; delivery: DeliveryOffer
}

const { get } = useApi()
const { isAuthenticated } = useAuth()
const { getAssetUrl } = useAssetUrl()
const layout = computed(() => (isAuthenticated.value ? 'default' : 'public'))
const assetSrc = (p: string) => getAssetUrl(p, { width: 320 }) ?? ''
const money = (n: number) => `$${n.toFixed(2)}`
const placeLabel = (b: FoodPlace) => b.parish || b.city || b.municipality || ''

const search = ref('')
const locality = ref('')
const localities = ref<{ name: string; count: number }[]>([])
const items = ref<FoodPlace[]>([])
const page = ref(1)
const totalPages = ref(1)
const loading = ref(false)
const error = ref(false)
const sorted = computed(() => openFirst(items.value))

let requestId = 0
async function fetchPage(reset: boolean) {
  const id = ++requestId
  loading.value = true
  error.value = false
  try {
    const params = new URLSearchParams({ food: '1', page: String(reset ? 1 : page.value + 1), limit: '12' })
    if (search.value.trim()) params.set('search', search.value.trim())
    if (locality.value) params.set('locality', locality.value)
    const res = await get<{ data: FoodPlace[]; page: number; totalPages: number; localities?: { name: string; count: number }[] }>(`/catalog/directory?${params}`)
    if (id !== requestId) return
    items.value = reset ? res.data : [...items.value, ...res.data]
    page.value = res.page ?? (reset ? 1 : page.value + 1)
    totalPages.value = res.totalPages ?? 1
    if (res.localities?.length) localities.value = res.localities
  } catch {
    if (id === requestId) error.value = true
  } finally {
    if (id === requestId) loading.value = false
  }
}
function reload() { fetchPage(true) }
function loadMore() { fetchPage(false) }
function setLocality(name: string) { locality.value = name; fetchPage(true) }

let debounce: ReturnType<typeof setTimeout> | undefined
function onSearchInput() {
  clearTimeout(debounce)
  debounce = setTimeout(() => fetchPage(true), 350)
}

onMounted(() => fetchPage(true))
</script>
