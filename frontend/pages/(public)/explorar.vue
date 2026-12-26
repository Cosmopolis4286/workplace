<template>
  <NuxtLayout :name="layout">
    <div class="max-w-5xl mx-auto px-4 py-6">
      <header class="mb-5">
        <h1 class="text-2xl sm:text-3xl font-black text-gray-900">Explora tu comunidad</h1>
        <p class="text-sm text-gray-500 mt-1">Negocios y servicios cerca de ti. No necesitas cuenta para buscar.</p>
        <NuxtLink to="/comida" class="inline-flex items-center gap-1 mt-3 rounded-full bg-orange-50 border border-orange-100 px-3 py-1.5 text-xs font-semibold text-orange-700 hover:bg-orange-100">
          🍲 ¿Hambre? Mira la comida cerca de ti
        </NuxtLink>
      </header>

      <!-- Pestañas -->
      <div class="inline-flex rounded-xl bg-gray-100 p-1 mb-4" role="tablist" aria-label="Qué buscar">
        <button
          v-for="t in tabs" :key="t.key" role="tab" :aria-selected="tab === t.key"
          class="px-4 py-2 text-sm font-semibold rounded-lg transition-colors"
          :class="tab === t.key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'"
          @click="setTab(t.key)"
        >{{ t.label }}</button>
      </div>

      <!-- Búsqueda -->
      <div class="relative mb-3">
        <input
          v-model="search" type="search" :placeholder="tab === 'negocios' ? 'Busca un negocio, producto o tipo…' : 'Busca un servicio u oficio…'"
          aria-label="Buscar"
          class="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none focus:border-workplace-red"
          @input="onSearchInput"
        />
      </div>

      <!-- Localidades -->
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
        >{{ l.name }} <span class="opacity-60">({{ l.count }})</span></button>
      </div>

      <!-- Estado -->
      <div v-if="error" class="rounded-xl bg-amber-50 border border-amber-100 p-4 text-sm text-amber-800 mb-4">
        No pudimos cargar los resultados. Revisa tu conexión e intenta de nuevo.
        <button class="underline font-semibold ml-1" @click="reload">Reintentar</button>
      </div>

      <div v-if="loading && !items.length" class="grid sm:grid-cols-2 gap-3" aria-busy="true">
        <div v-for="n in 4" :key="n" class="h-28 rounded-2xl bg-gray-100 animate-pulse" />
      </div>

      <p v-else-if="!loading && !items.length && !error" class="rounded-2xl bg-white border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
        No encontramos resultados{{ locality ? ` en ${locality}` : '' }}. Prueba con otra palabra o quita el filtro de localidad.
      </p>

      <!-- Negocios -->
      <ul v-if="tab === 'negocios' && items.length" class="grid sm:grid-cols-2 gap-3">
        <li v-for="b in (items as Business[])" :key="b.id">
          <NuxtLink :to="`/loja/${b.slug}`" class="flex gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm hover:shadow-md transition-shadow h-full">
            <div class="h-14 w-14 flex-shrink-0 overflow-hidden rounded-xl bg-red-50 flex items-center justify-center text-lg font-black text-workplace-red">
              <img v-if="b.storeLogo" :src="assetSrc(b.storeLogo)" :alt="b.name" class="h-full w-full object-cover" loading="lazy" />
              <span v-else>{{ b.name.charAt(0).toUpperCase() }}</span>
            </div>
            <div class="min-w-0">
              <h2 class="font-bold text-gray-900 truncate">{{ b.name }}</h2>
              <p class="text-xs text-gray-500 truncate">{{ [b.type, placeLabel(b)].filter(Boolean).join(' · ') }}</p>
              <p v-if="b.description" class="text-xs text-gray-500 mt-1 line-clamp-2">{{ b.description }}</p>
              <p class="mt-1.5 text-[11px] text-gray-400">
                <span v-if="b.avgRating">★ {{ b.avgRating.toFixed(1) }} ({{ b.reviewsCount }}) · </span>{{ b.productCount }} {{ b.productCount === 1 ? 'producto' : 'productos' }}
              </p>
              <TrustBadges :trust="b.trust" class="mt-1.5" />
              <p v-if="freshnessOf(b)" class="mt-1 text-[11px]" :class="b.catalogStale ? 'text-amber-700' : 'text-gray-400'">
                🕒 {{ freshnessOf(b)!.text }}
              </p>
            </div>
          </NuxtLink>
        </li>
      </ul>

      <!-- Servicios -->
      <ul v-if="tab === 'servicios' && items.length" class="grid sm:grid-cols-2 gap-3">
        <li v-for="s in (items as ServiceItem[])" :key="s.id">
          <NuxtLink :to="`/servicio/${s.id}`" class="flex gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm hover:shadow-md transition-shadow h-full">
            <div class="h-14 w-14 flex-shrink-0 overflow-hidden rounded-xl bg-blue-50 flex items-center justify-center text-xl">
              <img v-if="s.images?.[0]" :src="assetSrc(s.images[0])" :alt="s.name" class="h-full w-full object-cover" loading="lazy" />
              <span v-else aria-hidden="true">🛠️</span>
            </div>
            <div class="min-w-0 flex-1">
              <h2 class="font-bold text-gray-900 truncate">{{ s.name }}</h2>
              <p class="text-xs text-gray-500 truncate">{{ s.user.firstName }} {{ s.user.lastName }}{{ s.user.city ? ` · ${s.user.city}` : '' }}</p>
              <p class="mt-1 text-sm font-bold text-gray-900">
                ${{ Number(s.price).toLocaleString('es-VE') }}<span v-if="s.priceUnit" class="text-xs font-normal text-gray-400"> / {{ s.priceUnit }}</span>
              </p>
              <p class="mt-0.5 text-[11px] text-gray-400">
                <span v-if="s.user.rating">★ {{ s.user.rating.toFixed(1) }} ({{ s.user.reviewsCount }}) · </span>{{ serviceModalityLabels(s.modalities).join(' / ') }}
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

      <!-- Invitación -->
      <aside v-if="!isAuthenticated" class="mt-8 rounded-2xl bg-gradient-to-r from-red-50 to-orange-50 border border-red-100 p-5">
        <h2 class="font-bold text-gray-900">¿Tienes un negocio o ofreces un servicio?</h2>
        <p class="text-sm text-gray-600 mt-1">Crea tu tienda gratis, recibe solicitudes sin perderlas entre chats y comparte tu QR.</p>
        <NuxtLink to="/register" class="inline-block mt-3 rounded-xl bg-workplace-red px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-700">Registrarme gratis</NuxtLink>
      </aside>
    </div>
  </NuxtLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { useAuth } from '~/composables/auth/useAuth'
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import { serviceModalityLabels } from '~/utils/serviceFormat'
import { catalogFreshnessLabel, type TrustSignals } from '~/utils/trust'
import TrustBadges from '~/components/common/TrustBadges.vue'
import type { CatalogService } from '~/composables/services/useServices'

// Directorio público: se puede buscar sin sesión; actuar (consultar, pedir)
// pide cuenta en la ficha de cada negocio o servicio.
definePageMeta({ layout: false })
useHead({
  title: 'Explora negocios y servicios · WorkPlace',
  meta: [{ name: 'description', content: 'Encuentra negocios, productos y servicios de tu comunidad en WorkPlace, sin necesidad de cuenta.' }],
})

interface Business {
  id: string; name: string; slug: string; type: string | null; description: string | null
  city: string | null; municipality: string | null; parish: string | null
  avgRating: number | null; reviewsCount: number; storeLogo: string | null; productCount: number
  trust?: TrustSignals; catalogUpdatedAt?: string | null; catalogStale?: boolean
}
type ServiceItem = CatalogService

const route = useRoute()
const { get } = useApi()
const { isAuthenticated } = useAuth()
const { getAssetUrl } = useAssetUrl()
const layout = computed(() => (isAuthenticated.value ? 'default' : 'public'))
const assetSrc = (p: string) => getAssetUrl(p, { width: 320 }) ?? ''

const tabs = [
  { key: 'negocios', label: 'Negocios' },
  { key: 'servicios', label: 'Servicios' },
] as const
type TabKey = (typeof tabs)[number]['key']

const tab = ref<TabKey>(route.query.tab === 'servicios' ? 'servicios' : 'negocios')
const search = ref(typeof route.query.q === 'string' ? route.query.q : '')
const locality = ref(typeof route.query.localidad === 'string' ? route.query.localidad : '')
const localities = ref<{ name: string; count: number }[]>([])
const items = ref<(Business | ServiceItem)[]>([])
const page = ref(1)
const totalPages = ref(1)
const loading = ref(false)
const error = ref(false)

function freshnessOf(b: Business) {
  return catalogFreshnessLabel(b.catalogUpdatedAt, !!b.catalogStale)
}

function placeLabel(b: Business) {
  return b.parish || b.city || b.municipality || ''
}

let requestId = 0
async function fetchPage(reset: boolean) {
  const id = ++requestId
  loading.value = true
  error.value = false
  try {
    const params = new URLSearchParams({ page: String(reset ? 1 : page.value + 1), limit: '12' })
    if (search.value.trim()) params.set('search', search.value.trim())
    if (locality.value) params.set(tab.value === 'negocios' ? 'locality' : 'city', locality.value)
    const path = tab.value === 'negocios' ? '/catalog/directory' : '/services/catalog'
    const res = await get<{ data: (Business | ServiceItem)[]; page: number; totalPages: number; localities?: { name: string; count: number }[] }>(`${path}?${params}`)
    if (id !== requestId) return // llegó una búsqueda más nueva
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

function syncUrl() {
  navigateTo(
    { path: '/explorar', query: { tab: tab.value, q: search.value.trim() || undefined, localidad: locality.value || undefined } },
    { replace: true },
  )
}
function reload() { fetchPage(true) }
function loadMore() { fetchPage(false) }
function setTab(k: TabKey) { if (tab.value === k) return; tab.value = k; items.value = []; syncUrl(); fetchPage(true) }
function setLocality(name: string) { locality.value = name; syncUrl(); fetchPage(true) }

let debounce: ReturnType<typeof setTimeout> | undefined
function onSearchInput() {
  clearTimeout(debounce)
  debounce = setTimeout(() => { syncUrl(); fetchPage(true) }, 350)
}

onMounted(async () => {
  // Las localidades salen del directorio de negocios aunque se abra «Servicios».
  if (tab.value === 'servicios') {
    try {
      const r = await get<{ localities?: { name: string; count: number }[] }>('/catalog/directory?limit=1')
      localities.value = r.localities ?? []
    } catch { /* sin chips de localidad */ }
  }
  fetchPage(true)
})
</script>
