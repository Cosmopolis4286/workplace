<template>
  <div class="flex-1 min-w-0">
    <!-- Toolbar -->
    <div class="flex items-center justify-between mb-4 gap-3">
      <div>
        <p class="text-sm font-bold text-gray-800">
          <span v-if="loading">Buscando...</span>
          <span v-else><span class="text-red-600">{{ total }}</span> {{ total === 1 ? ' producto disponible' : ' productos disponibles' }}</span>
        </p>
        <p v-if="activeCategory || activeCommerceId" class="text-xs text-gray-400 mt-0.5">
          <span v-if="activeCategory">Categoría: <strong>{{ activeCategory }}</strong></span>
          <span v-if="activeCategory && activeCommerceId"> · </span>
          <span v-if="activeCommerceId">{{ commerces.find(r => r.id === activeCommerceId)?.name }}</span>
        </p>
      </div>
      <div class="flex min-w-0 items-center gap-2 lg:hidden">
        <button
          class="flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-xs font-bold border border-gray-200 rounded-xl px-3 py-2 bg-white text-gray-700 whitespace-nowrap"
          @click="$emit('open-filters')"
        >
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4h18M6 8h12M9 12h6M11 16h2"/>
          </svg>
          Filtros
        </button>
        <select :value="selectedSort" class="min-w-0 max-w-[10rem] truncate min-h-[44px] sm:min-h-0 text-xs font-medium border border-gray-200 rounded-xl px-3 py-2 bg-white text-gray-700 outline-none" @change="$emit('apply-sort', ($event.target as HTMLSelectElement).value)">
          <option v-for="opt in sortOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
        </select>
      </div>
    </div>

    <ActiveFilterChips :chips="activeChips" accent="red" @clear-all="$emit('reset-filters')" />

    <TagChips endpoint="/catalog/tags" :model-value="activeTag" accent="red" @update:model-value="$emit('tag-click', $event)" />

    <p v-if="correction" class="mb-4 text-sm text-gray-600">
      Mostrando resultados para <strong class="text-gray-900">«{{ correction.to }}»</strong>
      <span class="text-gray-400">(buscaste «{{ correction.from }}»)</span>
    </p>

    <div v-if="locationTierLabel" class="flex items-center gap-1.5 text-xs font-medium text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2 mb-4">
      <svg class="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/>
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/>
      </svg>
      {{ locationTierLabel }}
    </div>

    <RecentlyViewedStrip :items="recentlyViewedItems" accent="red" @open="$emit('open-recently-viewed', $event)" />

    <!-- Error -->
    <div v-if="error" class="bg-red-50 border border-red-200 rounded-2xl p-6 text-center">
      <p class="text-sm font-semibold text-red-700 mb-3">{{ error }}</p>
      <button class="px-4 py-2 bg-red-600 text-white text-xs font-bold rounded-xl" @click="$emit('retry')">Reintentar</button>
    </div>

    <!-- Skeleton -->
    <div v-else-if="loading" class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
      <div v-for="n in 8" :key="n" class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden animate-pulse">
        <div class="aspect-[4/3] bg-gray-200" />
        <div class="p-3 space-y-2">
          <div class="h-3 bg-gray-200 rounded w-3/4" />
          <div class="h-3 bg-gray-200 rounded w-1/2" />
          <div class="flex items-center justify-between mt-3">
            <div class="h-4 bg-gray-200 rounded w-16" />
            <div class="h-7 w-14 bg-gray-200 rounded-xl" />
          </div>
        </div>
      </div>
    </div>

    <!-- Vacío -->
    <div v-else-if="visibleProducts.length === 0" class="bg-white rounded-2xl border border-gray-100 py-16 text-center">
      <div class="w-16 h-16 bg-gray-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
        <svg class="w-8 h-8 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path v-if="showFavoritesOnly" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4.318 6.318a4.5 4.5 0 016.364 0L12 7.636l1.318-1.318a4.5 4.5 0 116.364 6.364L12 21l-7.682-7.682a4.5 4.5 0 010-6.364z"/>
          <path v-else stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
        </svg>
      </div>
      <p class="text-base font-bold text-gray-800 mb-1">Sin resultados</p>
      <p class="text-sm text-gray-400 mb-6">
        <span v-if="showFavoritesOnly">Aún no tienes productos favoritos</span>
        <span v-else>{{ searchInput ? `No hay productos para "${searchInput}"` : 'No hay productos con estos filtros' }}</span>
      </p>
      <div v-if="!showFavoritesOnly && wordSuggestions.length" class="mb-6 px-4">
        <p class="text-xs text-gray-400 mb-2">Prueba buscando solo una palabra:</p>
        <div class="flex flex-wrap justify-center gap-2">
          <button
            v-for="w in wordSuggestions" :key="w"
            class="px-3 py-1.5 text-xs font-semibold rounded-full border border-red-200 text-red-600 bg-red-50 hover:bg-red-100 transition-colors"
            @click="$emit('search-word', w)"
          >{{ w }}</button>
        </div>
      </div>
      <NuxtLink
        v-if="!showFavoritesOnly && searchInput"
        :to="`/se-busca?q=${encodeURIComponent(searchInput)}`"
        class="mb-4 inline-block text-sm font-semibold text-red-600 underline underline-offset-2"
      >
        ¿No lo encuentras? Publica lo que buscas y los comercios te responden
      </NuxtLink>
      <button
        v-if="!showFavoritesOnly && activeSector"
        class="mb-4 text-xs font-semibold text-red-600 underline underline-offset-2"
        @click="$emit('clear-sector')"
      >
        Estás viendo solo {{ sectorMeta(activeSector)?.label.toLowerCase() ?? 'un ramo' }}: buscar también en los demás ramos
      </button>
      <p v-if="!showFavoritesOnly && activeChips.length" class="text-xs text-gray-400 mb-4 px-4">
        Tienes {{ activeChips.length }} {{ activeChips.length === 1 ? 'filtro activo' : 'filtros activos' }}; quitarlos puede mostrar más resultados.
      </p>
      <button v-if="showFavoritesOnly" class="px-5 py-2.5 bg-red-600 text-white text-sm font-bold rounded-xl hover:bg-red-700 transition-colors" @click="$emit('update:show-favorites-only', false)">Ver todos los productos</button>
      <button v-else class="px-5 py-2.5 bg-red-600 text-white text-sm font-bold rounded-xl hover:bg-red-700 transition-colors" @click="$emit('reset-filters')">{{ activeChips.length ? 'Quitar filtros' : 'Ver todos los productos' }}</button>
    </div>

    <!-- Grid -->
    <div v-else class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
      <CatalogProductCard
        v-if="sponsored"
        :key="`sponsored-${sponsored.id}`" :product="sponsored" sponsored
        :isOwner="isOwnProduct(sponsored)" :isFavorite="isFavorite(sponsored.id)"
        @view="$emit('view-product', sponsored)" @order="$emit('order-product', sponsored)" @toggle-favorite="$emit('toggle-favorite', $event)"
        @toggle-status="$emit('toggle-product-status', $event)" @edit="$emit('edit-product', $event)" @delete="$emit('delete-product', $event)"
      />
      <CatalogProductCard
        v-for="product in visibleProducts" :key="product.id" :product="product"
        :isOwner="isOwnProduct(product)" :isFavorite="isFavorite(product.id)"
        @view="$emit('view-product', product)" @order="$emit('order-product', product)" @toggle-favorite="$emit('toggle-favorite', $event)"
        @toggle-status="$emit('toggle-product-status', $event)" @edit="$emit('edit-product', $event)" @delete="$emit('delete-product', $event)"
      />
    </div>

    <SearchPagination :current-page="currentPage" :total-pages="totalPages" accent="red" @change-page="$emit('change-page', $event)" />
  </div>
</template>

<script setup lang="ts">
import CatalogProductCard from '~/components/catalog/CatalogProductCard.vue'
import { sectorMeta } from '~/utils/commerceSectors'
import ActiveFilterChips from '~/components/search/ActiveFilterChips.vue'
import TagChips from '~/components/search/TagChips.vue'
import RecentlyViewedStrip from '~/components/search/RecentlyViewedStrip.vue'
import SearchPagination from '~/components/search/SearchPagination.vue'
import type { CatalogProduct, CatalogCommerce, CatalogSortBy } from '~/composables/catalog/useCatalog'
import type { FilterChip } from '~/composables/catalog/useCatalogFilters'
import type { RecentlyViewedItem } from '~/composables/search/useRecentlyViewed'

const props = defineProps<{
  loading: boolean
  error: string | null
  total: number
  totalPages: number
  currentPage: number
  activeCategory: string | null
  activeCommerceId: string | null
  commerces: readonly CatalogCommerce[]
  selectedSort: CatalogSortBy
  sortOptions: { value: CatalogSortBy; label: string }[]
  activeChips: FilterChip[]
  activeTag: string
  locationTierLabel: string | null
  correction?: { from: string; to: string } | null
  recentlyViewedItems: RecentlyViewedItem[]
  visibleProducts: readonly CatalogProduct[]
  /** Producto patrocinado de la búsqueda (uno, rotulado), o null. */
  sponsored?: CatalogProduct | null
  showFavoritesOnly: boolean
  searchInput: string
  activeSector?: string
  isOwnProduct: (product: CatalogProduct) => boolean
  isFavorite: (id: string) => boolean
}>()

defineEmits<{
  'clear-sector': []
  'search-word': [word: string]
  'apply-sort': [value: string]
  'reset-filters': []
  'tag-click': [tag: string]
  'open-recently-viewed': [item: RecentlyViewedItem]
  retry: []
  'update:show-favorites-only': [value: boolean]
  'view-product': [product: CatalogProduct]
  'order-product': [product: CatalogProduct]
  'toggle-favorite': [id: string]
  'change-page': [page: number]
  'toggle-product-status': [productId: string]
  'edit-product': [productId: string]
  'delete-product': [productId: string]
  'open-filters': []
}>()

// Con consultas de varias palabras sin resultados, ofrecer buscar cada palabra por separado
const wordSuggestions = computed(() => {
  const words = props.searchInput
    .split(/\s+/)
    .map(w => w.trim())
    .filter(w => w.length >= 3)
  return words.length > 1 ? [...new Set(words)].slice(0, 5) : []
})
</script>
