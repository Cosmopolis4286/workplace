<template>
  <div class="min-h-screen bg-gray-50">

    <SearchHero
      :active-tab="activeTab"
      :active-tab-data="activeTabData"
      :search-tabs="searchTabs"
      :first-name="firstName"
      :hero-title="heroTitle"
      :greeting="greeting"
      :greeting-emoji="greetingEmoji"
      :display-count="displayCount"
      :display-groups="displayGroups"
      :search-input="searchInput"
      :show-suggestions="showSuggestions"
      :recent-searches-for-tab="recentSearchesForTab"
      @set-tab="setTab"
      @update:search-input="onSearchInputChange"
      @focus="handleSearchFocus"
      @blur="handleSearchBlur"
      @enter="handleSearchEnter"
      @clear="clearSearch"
      @apply-recent-search="applyRecentSearch"
      @remove-recent-search="removeRecentSearch"
    />

    <SectorSwitcher
      v-if="activeTab === 'productos'"
      :model-value="pQuery.sector"
      :counts="pSectorCounts"
      @update:model-value="pSetSector"
    >
      <span class="h-6 w-px flex-shrink-0 bg-gray-200" aria-hidden="true" />
      <button
        type="button"
        :aria-pressed="pQuery.openNow"
        class="inline-flex flex-shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 min-h-[44px] sm:min-h-0 text-xs font-semibold whitespace-nowrap transition-colors"
        :class="pQuery.openNow ? 'border-green-600 bg-green-50 text-green-800' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'"
        @click="pToggleOpenNow"
      >
        <span class="h-2 w-2 rounded-full" :class="pQuery.openNow ? 'bg-green-600' : 'bg-gray-300'" />
        Abierto ahora
      </button>
    </SectorSwitcher>

    <CategoryTabsBar
      :active-tab="activeTab"
      :can-propose-category="canProposeCategory"
      :p-active-category="pActiveCategory"
      :p-categories="showProductCategories ? pCategories : []"
      :p-loading-categories="showProductCategories && pLoadingCategories"
      :p-favorites="pFavorites"
      :p-show-favorites-only="pShowFavoritesOnly"
      :s-active-category-id="sActiveCategoryId"
      :s-categories="sCategories"
      :s-loading-categories="sLoadingCategories"
      :j-active-category-id="jActiveCategoryId"
      :j-categories="jCategories"
      :j-loading-categories="jLoadingCategories"
      :suggested-job-category="suggestedJobCategory"
      :user-category-name="userCategoryName"
      :has-active-location-filter="hasActiveLocationFilter"
      :active-location-query="activeLocationQuery"
      @p-clear-category="pClearCategory"
      @update:p-show-favorites-only="pShowFavoritesOnly = $event"
      @p-filter-by-category="pFilterByCategory"
      @s-clear-category="sClearCategory"
      @s-filter-by-category="sFilterByCategory"
      @j-clear-category="jClearCategory"
      @j-filter-by-category="jFilterByCategory"
      @open-propose-category="proposeModalOpen = true"
      @apply-location="onLocationApply"
    />

    <!-- ─── CUERPO PRINCIPAL ────────────────────────────────────────────────── -->
    <div class="max-w-6xl mx-auto px-4 sm:px-6 py-6">
      <CrossTabHint
        v-if="showCrossTabHint"
        :term="searchInput.trim()"
        :active-tab="activeTab"
        :counts="crossTabCounts"
        :tab-labels="tabLabels"
        @go="goToTabKeepingQuery"
      />
      <ReorderStrip
        v-if="showReorder"
        :suggestions="reorderSuggestions"
        :reordering-id="reorderingId"
        @reorder="reorderFromSuggestion"
      />
      <NearbyStoresStrip
        v-if="showNearbyStores"
        :stores="nearbyStores"
        :located="nearbyLocated"
        :active-commerce-id="pActiveCommerceId"
        @select="pFilterByCommerce"
      />
      <ShareSearchBar v-if="canShareSearch" :state="shareState" />
      <div class="flex gap-6 items-start">

        <ProductsSidebar
          v-if="activeTab === 'productos'"
          ref="pSidebarRef"
          :commerces="pCommerces"
          :active-commerce-id="pActiveCommerceId"
          :active-category="pActiveCategory"
          :total="pTotal"
          :price-min="pQuery.priceMin"
          :price-max="pQuery.priceMax"
          :selected-sort="pSelectedSort"
          :sort-options="sortOptions"
          :search-input="searchInput"
          @clear-commerce="pClearCommerce"
          @filter-by-commerce="pFilterByCommerce"
          @apply-price-range="pApplyPriceRange"
          @apply-sort="pApplySort"
          @reset-filters="pResetFilters"
        />
        <ServicesSidebar
          v-else-if="activeTab === 'servicios'"
          ref="sSidebarRef"
          :providers="sProviders"
          :active-provider-id="sActiveProviderId"
          :active-category-id="sActiveCategoryId"
          :total="sTotal"
          :selected-sort="sSelectedSort"
          :sort-options="serviceSortOptions"
          :search-input="searchInput"
          :filters="sFilters"
          @set-filters="sSetFilters"
          @clear-provider="sClearProvider"
          @filter-by-provider="sFilterByProvider"
          @apply-sort="sApplySort"
          @reset-filters="sResetFilters"
        />
        <JobsSidebar
          v-else-if="activeTab === 'empleos'"
          ref="jSidebarRef"
          :active-category-id="jActiveCategoryId"
          :active-type="jActiveType"
          :active-modality="jActiveModality"
          :selected-sort="jSelectedSort"
          :sort-options="jobSortOptions"
          :search-input="searchInput"
          @clear-type="jClearType"
          @filter-by-type="jFilterByType"
          @clear-modality="jClearModality"
          @filter-by-modality="jFilterByModality"
          @apply-sort="jApplySort"
          @reset-filters="jResetFilters"
        />

        <ProductsResults
          v-if="activeTab === 'productos'"
          :loading="pLoading"
          :error="pError"
          :total="pTotal"
          :total-pages="pTotalPages"
          :current-page="pCurrentPage"
          :active-category="pActiveCategory"
          :active-commerce-id="pActiveCommerceId"
          :commerces="pCommerces"
          :selected-sort="pSelectedSort"
          :sort-options="sortOptions"
          :active-chips="pActiveChips"
          :active-tag="pActiveTag"
          :location-tier-label="pLocationTierLabel"
          :correction="pCorrection"
          :sponsored="pSponsored"
          :recently-viewed-items="recentlyViewedForTab"
          :visible-products="pVisibleProducts"
          :show-favorites-only="pShowFavoritesOnly"
          :search-input="searchInput"
          :is-own-product="isOwnProduct"
          :is-favorite="isFavorite"
          @apply-sort="pApplySort"
          @reset-filters="pResetFilters"
          :active-sector="pQuery.sector"
          @clear-sector="pSetSector('')"
          @search-word="onSearchInputChange"
          @tag-click="tag => onTagClick('productos', tag)"
          @open-recently-viewed="openRecentlyViewed"
          @retry="pLoadProducts"
          @update:show-favorites-only="pShowFavoritesOnly = $event"
          @view-product="openProduct"
          @order-product="openOrderModal"
          @toggle-favorite="toggleFavorite"
          @change-page="pChangePage"
          @toggle-product-status="onToggleProductStatus"
          @edit-product="onEditProduct"
          @delete-product="onDeleteProduct"
          @open-filters="openFilters('productos')"
        />
        <ServicesResults
          v-else-if="activeTab === 'servicios'"
          :loading="sLoading"
          :error="sError"
          :total="sTotal"
          :total-pages="sTotalPages"
          :current-page="sCurrentPage"
          :active-category-id="sActiveCategoryId"
          :active-provider-id="sActiveProviderId"
          :categories="sCategories"
          :providers="sProviders"
          :selected-sort="sSelectedSort"
          :sort-options="serviceSortOptions"
          :active-tag="sActiveTag"
          :location-tier-label="sLocationTierLabel"
          :recently-viewed-items="recentlyViewedForTab"
          :services="sServices"
          :search-input="searchInput"
          :is-own-service="isOwnService"
          :default-rate="defaultRate"
          @apply-sort="sApplySort"
          @reset-filters="sResetFilters"
          @tag-click="tag => onTagClick('servicios', tag)"
          @open-recently-viewed="openRecentlyViewed"
          @retry="sLoadServices"
          @view-service="openService"
          @change-page="sChangePage"
          @toggle-service-status="onToggleServiceStatus"
          @view-service-metrics="onViewServiceMetrics"
          @edit-service="onEditService"
          @delete-service="onDeleteService"
          @open-filters="openFilters('servicios')"
        />
        <JobsResults
          v-else-if="activeTab === 'empleos'"
          :loading="jLoading"
          :error="jError"
          :total="jTotal"
          :total-pages="jTotalPages"
          :current-page="jCurrentPage"
          :active-category-id="jActiveCategoryId"
          :active-type="jActiveType"
          :active-modality="jActiveModality"
          :categories="jCategories"
          :selected-sort="jSelectedSort"
          :sort-options="jobSortOptions"
          :active-tag="jActiveTag"
          :location-tier-label="jLocationTierLabel"
          :recently-viewed-items="recentlyViewedForTab"
          :jobs="jJobs"
          :search-input="searchInput"
          :is-own-job="isOwnJob"
          :can-view-applications="!!user && hasJobSeekerProfile"
          @open-my-applications="showMyApplications = true"
          @apply-sort="jApplySort"
          @reset-filters="jResetFilters"
          @tag-click="tag => onTagClick('empleos', tag)"
          @open-recently-viewed="openRecentlyViewed"
          @retry="jLoadJobs"
          @view-job="openJob"
          @change-page="jChangePage"
          @toggle-job-status="onToggleJobStatus"
          @edit-job="onEditJob"
          @delete-job="onDeleteJob"
          @open-filters="openFilters('empleos')"
        />

      </div>
    </div>

    <!-- ─── Scroll to top ──────────────────────────────────────────────────── -->
    <Teleport to="body">
      <Transition enter-active-class="duration-200 ease-out" enter-from-class="opacity-0 scale-75" enter-to-class="opacity-100 scale-100"
        leave-active-class="duration-150 ease-in" leave-from-class="opacity-100 scale-100" leave-to-class="opacity-0 scale-75">
        <button v-if="showScrollTop"
          class="fixed bottom-8 right-8 z-[150] w-11 h-11 rounded-2xl bg-white shadow-xl border border-gray-100 flex items-center justify-center text-gray-600 hover:text-white hover:border-transparent transition-all duration-200 active:scale-90"
          :class="activeTab === 'productos' ? 'hover:bg-red-600' : activeTab === 'servicios' ? 'hover:bg-blue-600' : 'hover:bg-emerald-600'"
          @click="scrollToTop">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 15l7-7 7 7"/>
          </svg>
        </button>
      </Transition>

      <ProductDetailModal
        :product="selectedProduct"
        :is-own-product="selectedProduct ? isOwnProduct(selectedProduct) : false"
        :default-rate="defaultRate"
        @close="selectedProduct = null"
        @order="selectedProduct && openOrderModal(selectedProduct)"
      />

      <ServiceDetailModal
        :service="selectedService"
        :is-own-service="selectedService ? isOwnService(selectedService) : false"
        :default-rate="defaultRate"
        @close="selectedService = null"
        @request="selectedService && openServiceRequestModal(selectedService)"
        @profile-visit="selectedService && trackProfileVisit(selectedService)"
        @report="reportingService = selectedService"
      />

      <JobDetailModal
        :job="selectedJob"
        :is-own="selectedJob ? isOwnJob(selectedJob) : false"
        :application="selectedJob ? applicationFor(selectedJob.id) : undefined"
        @close="selectedJob = null"
        @apply="startApplying"
      />
      <JobApplyModal v-model="showApplyModal" :job="applyingJob" @applied="onApplied" />
      <MyApplicationsModal v-model="showMyApplications" />

      <!-- Modal pedido individual -->
      <CatalogOrderModal v-model="showOrderModal" :product="orderProduct" @success="onOrderSuccess" />

      <!-- Modal solicitud de servicio -->
      <CatalogServiceRequestModal v-model="showServiceRequestModal" :service="serviceRequestTarget" @success="onServiceRequestSuccess" />

      <!-- Modal proponer categoría -->
      <ProposeCategoryModal :is-open="proposeModalOpen" :target="proposeCategoryTarget" @close="proposeModalOpen = false" @success="onProposeCategorySuccess" />

      <!-- Botón flotante carrito (solo en tab productos) -->
      <Transition
        enter-active-class="duration-300 ease-out"
        enter-from-class="opacity-0 translate-y-4 scale-90"
        enter-to-class="opacity-100 translate-y-0 scale-100"
        leave-active-class="duration-200 ease-in"
        leave-from-class="opacity-100 translate-y-0 scale-100"
        leave-to-class="opacity-0 translate-y-4 scale-90"
      >
        <button
          v-if="activeTab === 'productos' && cartTotalItems > 0"
          class="fixed bottom-6 right-6 z-[350] flex items-center gap-3 bg-red-600 hover:bg-red-700 active:scale-95 text-white font-black text-sm px-5 py-3.5 rounded-2xl shadow-xl shadow-red-300 transition-all duration-200"
          @click="openCart"
        >
          <!-- Icono carrito -->
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
              d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"/>
          </svg>
          <span>Ver carrito</span>
          <!-- Badge cantidad -->
          <span class="bg-white text-red-600 text-xs font-black w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0">
            {{ cartTotalItems > 99 ? '99+' : cartTotalItems }}
          </span>
          <!-- Precio total -->
          <span class="border-l border-red-400/60 pl-3 text-red-100 font-semibold text-xs">
            ${{ formatPrice(cartTotalPrice) }}
          </span>
        </button>
      </Transition>

      <!-- Toast éxito pedido -->
      <Transition enter-active-class="duration-300 ease-out" enter-from-class="opacity-0 translate-y-4" enter-to-class="opacity-100 translate-y-0"
        leave-active-class="duration-200 ease-in" leave-from-class="opacity-100" leave-to-class="opacity-0">
        <div v-if="orderToast" class="fixed bottom-6 left-1/2 -translate-x-1/2 z-[300] bg-green-600 text-white text-sm font-semibold px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"/></svg>
          ¡Pedido enviado! El comercio se pondrá en contacto contigo.
        </div>
      </Transition>

      <!-- Toast éxito solicitud de servicio -->
      <Transition enter-active-class="duration-300 ease-out" enter-from-class="opacity-0 translate-y-4" enter-to-class="opacity-100 translate-y-0"
        leave-active-class="duration-200 ease-in" leave-from-class="opacity-100" leave-to-class="opacity-0">
        <div v-if="serviceToast" class="fixed bottom-6 left-1/2 -translate-x-1/2 z-[300] bg-blue-600 text-white text-sm font-semibold px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"/></svg>
          <span>Consulta enviada. El prestador te responderá por el chat.</span>
          <NuxtLink to="/service-requests?view=inquiries&as=client" class="underline underline-offset-2 whitespace-nowrap" @click="serviceToast = false">Ver mis consultas</NuxtLink>
        </div>
      </Transition>

      <!-- Toast éxito propuesta de categoría -->
      <Transition enter-active-class="duration-300 ease-out" enter-from-class="opacity-0 translate-y-4" enter-to-class="opacity-100 translate-y-0"
        leave-active-class="duration-200 ease-in" leave-from-class="opacity-100" leave-to-class="opacity-0">
        <div v-if="categoryProposalToast" class="fixed bottom-6 left-1/2 -translate-x-1/2 z-[300] bg-gray-800 text-white text-sm font-semibold px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"/></svg>
          ¡Propuesta enviada! Un administrador la revisará pronto.
        </div>
      </Transition>
    </Teleport>

    <ReportProblemModal
      v-if="reportingService"
      :model-value="true"
      entity-type="SERVICE"
      :entity-id="reportingService.id"
      @update:model-value="reportingService = null"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { CatalogProduct, CatalogSortBy } from '~/composables/catalog/useCatalog'
import type { CatalogService, ServiceSortBy } from '~/composables/services/useServices'
import type { Job, JobSortBy } from '~/composables/jobs/useJobs'
import type { ProposedCategoryTarget } from '~/composables/admin/useProposedCategories'
import { useJobs } from '~/composables/jobs/useJobs'
import { useExchangeRates } from '~/composables/wallets/useExchangeRates'
import { useCart } from '~/composables/catalog/useCart'
import { useSearchTabs } from '~/composables/search/useSearchTabs'
import { useCatalogFilters } from '~/composables/catalog/useCatalogFilters'
import { useRecentSearches } from '~/composables/search/useRecentSearches'
import { useRecentlyViewed, type RecentlyViewedItem } from '~/composables/search/useRecentlyViewed'
import { useAnimatedCounter } from '~/composables/search/useAnimatedCounter'
import { useMyServices } from '~/composables/services/useMyServices'
import { useMenu } from '~/composables/catalog/useMenu'
import { useConfirm } from '~/composables/ui/useConfirm'
import SearchHero from '~/components/search/SearchHero.vue'
import CrossTabHint from '~/components/search/CrossTabHint.vue'
import { useCrossTabCounts } from '~/composables/search/useCrossTabCounts'
import SectorSwitcher from '~/components/search/SectorSwitcher.vue'
import CategoryTabsBar from '~/components/search/CategoryTabsBar.vue'
import ProductsSidebar from '~/components/search/ProductsSidebar.vue'
import ServicesSidebar from '~/components/search/ServicesSidebar.vue'
import JobsSidebar from '~/components/search/JobsSidebar.vue'
import ProductsResults from '~/components/search/ProductsResults.vue'
import NearbyStoresStrip from '~/components/search/NearbyStoresStrip.vue'
import ReorderStrip from '~/components/search/ReorderStrip.vue'
import ShareSearchBar from '~/components/search/ShareSearchBar.vue'
import { hasSearchToShare } from '~/utils/searchShare'
import { useReorderSuggestions } from '~/composables/catalog/useReorderSuggestions'
import { useNearbyStores } from '~/composables/catalog/useNearbyStores'
import { useUnmetSearchReport } from '~/composables/search/useUnmetSearchReport'
import ServicesResults from '~/components/search/ServicesResults.vue'
import JobsResults from '~/components/search/JobsResults.vue'
import ProductDetailModal from '~/components/search/ProductDetailModal.vue'
import ServiceDetailModal from '~/components/search/ServiceDetailModal.vue'
import JobDetailModal from '~/components/search/JobDetailModal.vue'
import JobApplyModal from '~/components/jobs/JobApplyModal.vue'
import { useJobSeekerProfile } from '~/composables/jobs/useJobSeekerProfile'
import MyApplicationsModal from '~/components/jobs/MyApplicationsModal.vue'
import ReportProblemModal from '~/components/modals/ReportProblemModal.vue'

definePageMeta({ layout: 'default' })

// ─── Carrito ──────────────────────────────────────────────────────────────────
const { totalItems: cartTotalItems, totalPrice: cartTotalPrice, openCart } = useCart()

// ─── Productos ────────────────────────────────────────────────────────────────
const {
  products: pProducts, categories: pCategories, commerces: pCommerces,
  loading: pLoading, loadingCategories: pLoadingCategories,
  error: pError, total: pTotal, totalPages: pTotalPages, query: pQuery,
  locationTier: pLocationTier, correction: pCorrection, sponsored: pSponsored,
  loadCategories: pLoadCategories, loadCommerces: pLoadCommerces, loadProducts: pLoadProducts,
  search: pSearch, filterByCategory: pFilterByCategory, filterByCommerce: pFilterByCommerce,
  filterByPriceRange: pFilterByPriceRange,
  changePage: pChangePage, changeSort: pChangeSort, resetFilters: pResetFilters,
  filterByLocation: pFilterByLocation, toggleOpenNow: pToggleOpenNow,
  sectorCounts: pSectorCounts, loadSectorCounts: pLoadSectorCounts, setSector: pSetSector, restoreSector: pRestoreSector,
  toggleFavorite, isFavorite, favorites: pFavorites,
  favoriteProducts: pFavoriteProducts, loadFavoriteProducts: pLoadFavoriteProducts, syncFavorites: pSyncFavorites,
} = useCatalog()

// ─── Servicios ────────────────────────────────────────────────────────────────
const {
  services: sServices, categories: sCategories, providers: sProviders,
  loading: sLoading, loadingCategories: sLoadingCategories,
  error: sError, total: sTotal, totalPages: sTotalPages, query: sQuery,
  locationTier: sLocationTier,
  loadCategories: sLoadCategories, loadProviders: sLoadProviders, loadServices: sLoadServices,
  search: sSearch, filterByCategory: sFilterByCategory, filterByProvider: sFilterByProvider,
  changePage: sChangePage, changeSort: sChangeSort, resetFilters: sResetFilters, setFilters: sSetFilters,
  filterByLocation: sFilterByLocation,
  trackServiceEvent,
} = useServices()

// ─── Empleos ──────────────────────────────────────────────────────────────────
const {
  jobs: jJobs, categories: jCategories,
  loading: jLoading, loadingCategories: jLoadingCategories,
  error: jError, total: jTotal, totalPages: jTotalPages, query: jQuery,
  locationTier: jLocationTier,
  loadCategories: jLoadCategories, loadJobs: jLoadJobs,
  search: jSearch, filterByCategory: jFilterByCategory,
  filterByType: jFilterByType, filterByModality: jFilterByModality,
  changePage: jChangePage, changeSort: jChangeSort, resetFilters: jResetFilters,
  filterByLocation: jFilterByLocation,
} = useJobs()

const { user, isAuthenticated } = useAuth()

// Obtener tasa de cambio para conversión
const { defaultRate, fetchRates } = useExchangeRates()

// ─── Gestión de publicaciones propias (pausar/eliminar inline, editar redirige) ─
const { toggleStatus: toggleServiceStatus, deleteService } = useMyServices()
const { toggleProductStatus, deleteProduct } = useMenu()
const { updateJob: updateJobStatus, deleteJob } = useJobs()
const { confirm } = useConfirm()

// ─── Search Tabs (dynamic from API) ──────────────────────────────────────────
const { tabs: searchTabs, loadTabs: loadSearchTabs } = useSearchTabs()

// ─── Estado local ─────────────────────────────────────────────────────────────
const route = useRoute()
const router = useRouter()
const initialized = ref(false)
const activeTab = ref<string>('productos')
const searchInput = ref('')
const searchFocused = ref(false)
const selectedProduct = ref<CatalogProduct | null>(null)
const selectedService = ref<CatalogService | null>(null)
const reportingService = ref<CatalogService | null>(null)
const selectedJob = ref<Job | null>(null)
const showScrollTop = ref(false)
const pSidebarRef = ref<{ open: boolean } | null>(null)
const sSidebarRef = ref<{ open: boolean } | null>(null)
const jSidebarRef = ref<{ open: boolean } | null>(null)

function openFilters(tab: 'productos' | 'servicios' | 'empleos') {
  if (tab === 'productos' && pSidebarRef.value) pSidebarRef.value.open = true
  else if (tab === 'servicios' && sSidebarRef.value) sSidebarRef.value.open = true
  else if (jSidebarRef.value) jSidebarRef.value.open = true
}
const showOrderModal = ref(false)
const orderProduct = ref<CatalogProduct | null>(null)
const orderToast = ref(false)
const showServiceRequestModal = ref(false)
const serviceRequestTarget = ref<CatalogService | null>(null)
const serviceToast = ref(false)
const pShowFavoritesOnly = ref(false)
const proposeModalOpen = ref(false)
const categoryProposalToast = ref(false)

const pSelectedSort = ref<CatalogSortBy>('relevance')
const sSelectedSort = ref<ServiceSortBy>('relevance')
const jSelectedSort = ref<JobSortBy>('relevance')

// "Más cerca" solo aparece si el comprador fijó su ubicación en el perfil.
const sortOptions = computed<{ value: CatalogSortBy; label: string }[]>(() => [
  { value: 'relevance', label: 'Relevancia' },
  { value: 'price_asc', label: 'Menor precio' },
  { value: 'price_desc', label: 'Mayor precio' },
  { value: 'name', label: 'Nombre A-Z' },
  { value: 'rating_desc', label: 'Mejor calificados' },
  { value: 'best_seller', label: 'Más vendidos' },
  { value: 'newest', label: 'Más recientes' },
  { value: 'fastest', label: 'Entrega más rápida' },
  ...(user.value?.latitude != null && user.value?.longitude != null
    ? [{ value: 'nearest' as const, label: 'Más cerca de mí' }]
    : []),
])
const serviceSortOptions: { value: ServiceSortBy; label: string }[] = [
  { value: 'relevance', label: 'Relevancia' },
  { value: 'rating', label: 'Mejor calificados' },
  { value: 'newest', label: 'Más recientes' },
  { value: 'price_asc', label: 'Menor precio' },
  { value: 'price_desc', label: 'Mayor precio' },
  { value: 'name', label: 'Nombre A-Z' },
]
const jobSortOptions: { value: JobSortBy; label: string }[] = [
  { value: 'relevance', label: 'Relevancia' },
  { value: 'newest', label: 'Más recientes' },
  { value: 'salary_asc', label: 'Menor salario' },
  { value: 'salary_desc', label: 'Mayor salario' },
]

// ─── Filtros activos (chips) ───────────────────────────────────────────────────
const { activeChips: pActiveChips } = useCatalogFilters({
  query: pQuery,
  categories: pCategories,
  commerces: pCommerces,
  searchInput,
  filterByCategory: pFilterByCategory,
  filterByCommerce: pFilterByCommerce,
  filterByPriceRange: pFilterByPriceRange,
  filterByLocation: pFilterByLocation,
  search: pSearch,
})

// ─── Zona (selector país/estado/ciudad) ────────────────────────────────────────
const activeLocationQuery = computed(() => {
  if (activeTab.value === 'productos') return { country: pQuery.value.country, state: pQuery.value.state, city: pQuery.value.city, municipality: pQuery.value.municipality, parish: pQuery.value.parish }
  if (activeTab.value === 'servicios') return { country: sQuery.value.country, state: sQuery.value.state, city: sQuery.value.city, municipality: sQuery.value.municipality, parish: sQuery.value.parish }
  return { country: jQuery.value.country, state: jQuery.value.state, city: jQuery.value.city, municipality: jQuery.value.municipality, parish: jQuery.value.parish }
})

const hasActiveLocationFilter = computed(() => {
  const q = activeLocationQuery.value
  return !!(q.country || q.state || q.city || ('municipality' in q && q.municipality) || ('parish' in q && q.parish))
})

function onLocationApply(country: string, state: string, city: string, municipality = '', parish = '') {
  if (activeTab.value === 'productos') pFilterByLocation(country, state, city, municipality, parish)
  else if (activeTab.value === 'servicios') sFilterByLocation(country, state, city, municipality, parish)
  else jFilterByLocation(country, state, city, municipality, parish)
}

// ─── Computed ─────────────────────────────────────────────────────────────────
const firstName = computed(() => user.value?.firstName || 'Usuario')

const activeTabData = computed(() =>
  searchTabs.value.find(t => t.key === activeTab.value) ?? null,
)

const canProposeCategory = computed(() => user.value?.role === 'PROFESIONAL')
// Valores del enum ProposedCategoryTarget del backend (@IsEnum): con
// 'PRODUCTO'/'SERVICIO'/'EMPLEO' la propuesta respondía 400 siempre.
const proposeCategoryTarget = computed<ProposedCategoryTarget>(() => {
  if (activeTab.value === 'productos') return 'PRODUCT'
  if (activeTab.value === 'servicios') return 'SERVICE'
  return 'JOB'
})
function onProposeCategorySuccess() {
  categoryProposalToast.value = true
  setTimeout(() => { categoryProposalToast.value = false }, 4000)
}

const heroTitle = computed(() => {
  if (activeTab.value === 'productos') return '¿Qué vas a pedir hoy?'
  if (activeTab.value === 'servicios') return '¿Qué servicio necesitas?'
  if (activeTab.value === 'empleos') return '¿Buscas trabajo?'
  return activeTabData.value ? `Busca ${activeTabData.value.label.toLowerCase()}` : '¿Qué buscas hoy?'
})

const pCurrentPage = computed(() => pQuery.value.page)
const pActiveCategory = computed(() => pQuery.value.categoryName)
const pActiveCommerceId = computed(() => pQuery.value.commerceId)
const sCurrentPage = computed(() => sQuery.value.page)
const sActiveCategoryId = computed(() => sQuery.value.categoryId)
const sActiveProviderId = computed(() => sQuery.value.userId)
const jCurrentPage = computed(() => jQuery.value.page)
const jActiveCategoryId = computed(() => jQuery.value.categoryId)
const jActiveType = computed(() => jQuery.value.type)
const jActiveModality = computed(() => jQuery.value.modality)

// ─── Zona / Cerca de mí ─────────────────────────────────────────────────────
function locationTierLabel(
  tier: 'parish' | 'city' | 'municipality' | 'state' | 'country' | null | undefined,
  loc: { city: string; state: string; country: string; municipality?: string; parish?: string },
): string | null {
  if (tier === 'parish') return `Mostrando resultados en ${loc.parish}`
  if (tier === 'city') return loc.parish ? `Sin resultados en esa parroquia. Mostrando resultados en ${loc.city}` : `Mostrando resultados en ${loc.city}`
  if (tier === 'municipality') return `Sin resultados en esa ciudad. Mostrando resultados en el municipio ${loc.municipality}`
  if (tier === 'state') return `Sin resultados en esa zona. Mostrando resultados en ${loc.state}`
  if (tier === 'country') return `Sin resultados en esa zona. Mostrando resultados en ${loc.country}`
  return null
}
const pLocationTierLabel = computed(() => {
  const q = pQuery.value
  if (!q.nearMe && !q.country && !q.state && !q.city && !q.municipality && !q.parish) return null
  const loc = q.nearMe ? { city: user.value?.city ?? '', state: user.value?.state ?? '', country: user.value?.country ?? '' } : q
  return locationTierLabel(pLocationTier.value, loc)
})
const sLocationTierLabel = computed(() => {
  const q = sQuery.value
  if (!q.nearMe && !q.country && !q.state && !q.city && !q.municipality && !q.parish) return null
  const loc = q.nearMe ? { city: user.value?.city ?? '', state: user.value?.state ?? '', country: user.value?.country ?? '' } : q
  return locationTierLabel(sLocationTier.value, loc)
})
const jLocationTierLabel = computed(() => {
  const q = jQuery.value
  if (!q.nearMe && !q.country && !q.state && !q.city && !q.municipality && !q.parish) return null
  const loc = q.nearMe ? { city: user.value?.city ?? '', state: user.value?.state ?? '', country: user.value?.country ?? '' } : q
  return locationTierLabel(jLocationTier.value, loc)
})

// ─── Sugerencia de categoría según rubro del usuario ──────────────────────────
const userCategoryName = computed(() => user.value?.category?.name ?? null)
const suggestedJobCategory = computed(() => {
  const name = userCategoryName.value
  if (!name) return null
  return jCategories.value.find(c => c.name.toLowerCase() === name.toLowerCase()) ?? null
})

// ─── Favoritos ────────────────────────────────────────────────────────────────
// Con sesión, los favoritos vienen completos de la cuenta (antes solo se veían
// los que estaban en la página cargada); sin sesión, se filtra la página.
const pVisibleProducts = computed(() => {
  if (!pShowFavoritesOnly.value) return pProducts.value
  if (isAuthenticated.value) return pFavoriteProducts.value.filter(p => pFavorites.value.includes(p.id))
  return pProducts.value.filter(p => pFavorites.value.includes(p.id))
})
watch(pShowFavoritesOnly, (on) => { if (on) pLoadFavoriteProducts() })

// ─── Búsquedas recientes ────────────────────────────────────────────────────────
const { recentSearchesForTab, addRecentSearch, removeRecentSearch } = useRecentSearches(activeTab)

function applyRecentSearch(term: string) {
  searchInput.value = term
  searchFocused.value = false
  if (activeTab.value === 'productos') pSearch(term)
  else if (activeTab.value === 'servicios') sSearch(term)
  else jSearch(term)
  addRecentSearch(term)
}

// ─── Vistos recientemente ───────────────────────────────────────────────────────
const { recentlyViewedForTab, addRecentlyViewed } = useRecentlyViewed(activeTab)

function openRecentlyViewed(item: RecentlyViewedItem) {
  if (item.type === 'producto') {
    const product = pProducts.value.find(p => p.id === item.id)
    if (product) openProduct(product)
  } else if (item.type === 'servicio') {
    const srv = sServices.value.find(s => s.id === item.id)
    if (srv) openService(srv)
  } else {
    const job = jJobs.value.find(j => j.id === item.id)
    if (job) openJob(job)
  }
}

// ─── Hero: contadores animados + saludo ──────────────────────────────────────
const { value: displayCount, animateTo: animateCount } = useAnimatedCounter()
const { value: displayGroups, animateTo: animateGroups } = useAnimatedCounter()

const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 12) return 'Buenos días'
  if (h < 19) return 'Buenas tardes'
  return 'Buenas noches'
})
const greetingEmoji = computed(() => {
  const h = new Date().getHours()
  if (h < 12) return '☀️'
  if (h < 19) return '🌤️'
  return '🌙'
})

watch([activeTab, pTotal, sTotal, jTotal, () => pCommerces.value.length, () => sProviders.value.length], () => {
  if (activeTab.value === 'productos') {
    animateCount(pTotal.value)
    animateGroups(pCommerces.value.length)
  } else if (activeTab.value === 'servicios') {
    animateCount(sTotal.value)
    animateGroups(sProviders.value.length)
  } else {
    animateCount(jTotal.value)
    animateGroups(jJobs.value.length > 0 ? [...new Set(jJobs.value.map(j => j.employer.id))].length : 0)
  }
}, { immediate: true })

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatPrice(price: number): string {
  return new Intl.NumberFormat('es-CO', { minimumFractionDigits: 0 }).format(price)
}

// ─── Acciones ─────────────────────────────────────────────────────────────────
// ─── Resultados en otras pestañas ─────────────────────────────────────────────
const { counts: crossTabCounts, request: requestCrossTabCounts } = useCrossTabCounts()
const tabLabels = computed<Record<string, string>>(() => {
  const fallback: Record<string, string> = { productos: 'Productos', servicios: 'Servicios', empleos: 'Empleos' }
  for (const t of searchTabs.value) fallback[t.key] = t.label
  return fallback
})
const activeTabTotal = computed(() =>
  activeTab.value === 'productos' ? pTotal.value : activeTab.value === 'servicios' ? sTotal.value : jTotal.value,
)
const activeTabLoading = computed(() =>
  activeTab.value === 'productos' ? pLoading.value : activeTab.value === 'servicios' ? sLoading.value : jLoading.value,
)
const showCrossTabHint = computed(() =>
  searchInput.value.trim().length >= 2 && !activeTabLoading.value && activeTabTotal.value === 0,
)
watch(searchInput, v => requestCrossTabCounts(v))

// Cambia de pestaña conservando lo que la persona buscó (setTab limpia el texto)
function goToTabKeepingQuery(tab: string) {
  const term = searchInput.value
  setTab(tab)
  searchInput.value = term
  onSearchInputChange(term)
}

function setTab(tab: string) {
  activeTab.value = tab
  searchInput.value = ''
}

function onSearchInputChange(value: string) {
  searchInput.value = value
  if (activeTab.value === 'productos') pSearch(value)
  else if (activeTab.value === 'servicios') sSearch(value)
  else jSearch(value)
}

// Click en un chip de tag popular: reusa la misma barra de búsqueda de texto
// (el backend ya matchea tags como parte del OR de búsqueda), así que
// clickear un tag es equivalente a escribirlo. Click de nuevo lo deselecciona.
const pActiveTag = computed(() => pQuery.value.search)
const sActiveTag = computed(() => sQuery.value.search)
const jActiveTag = computed(() => jQuery.value.search)

function onTagClick(tab: 'productos' | 'servicios' | 'empleos', tag: string) {
  searchInput.value = tag
  if (tab === 'productos') pSearch(tag)
  else if (tab === 'servicios') sSearch(tag)
  else jSearch(tag)
}

function clearSearch() {
  searchInput.value = ''
  if (activeTab.value === 'productos') pSearch('')
  else if (activeTab.value === 'servicios') sSearch('')
  else jSearch('')
}

function handleSearchFocus() {
  searchFocused.value = true
}

function handleSearchBlur() {
  // pequeño delay para permitir el click en una sugerencia
  setTimeout(() => { searchFocused.value = false }, 150)
  if (searchInput.value.trim()) addRecentSearch(searchInput.value)
}

function handleSearchEnter() {
  if (searchInput.value.trim()) addRecentSearch(searchInput.value)
  searchFocused.value = false
}

const showSuggestions = computed(() =>
  searchFocused.value && !searchInput.value && recentSearchesForTab.value.length > 0,
)

function pClearCategory() { if (pActiveCategory.value) pFilterByCategory(pActiveCategory.value) }
function pClearCommerce() { if (pActiveCommerceId.value) pFilterByCommerce(pActiveCommerceId.value) }
function pApplySort(val: string) { pSelectedSort.value = val as CatalogSortBy; pChangeSort(val as CatalogSortBy) }
function pApplyPriceRange(min: number | null, max: number | null) { pFilterByPriceRange(min, max) }

function sClearCategory() { sFilterByCategory(null) }
function sClearProvider() { sFilterByProvider(null) }
const sFilters = computed(() => ({
  priceMin: sQuery.value.priceMin,
  priceMax: sQuery.value.priceMax,
  modality: sQuery.value.modality,
  minRating: sQuery.value.minRating,
}))
function sApplySort(val: string) { sSelectedSort.value = val as ServiceSortBy; sChangeSort(val as ServiceSortBy) }
function jClearCategory() { jFilterByCategory(null) }
function jClearType() { jFilterByType(null) }
function jClearModality() { jFilterByModality(null) }
function jApplySort(val: string) { jSelectedSort.value = val as JobSortBy; jChangeSort(val as JobSortBy) }

// Un COMMERCE no puede pedir sus propios productos; un FREELANCER/COMMERCE no puede contratar sus propios servicios
function isOwnProduct(product: CatalogProduct): boolean {
  const u = user.value
  if (!u || !u.commerce) return false
  return u.commerce.id === product.commerce.id
}

function isOwnService(srv: CatalogService): boolean {
  const u = user.value
  if (!u) return false
  return u.id === srv.user.id
}

// ─── Postularse a un empleo ───────────────────────────────────────────────────
const { applicationFor, fetchMyApplications } = useJobApplications()
const { hasProfile: hasJobSeekerProfile, fetchMine: fetchMyProfiles, ensureActive: ensureJobSeeker } = useJobSeekerProfile()
const toast = useToast()
const showApplyModal = ref(false)
const showMyApplications = ref(false)
const applyingJob = ref<Job | null>(null)

// Con sesión se sabe a qué empleos ya se postuló, para no ofrecerlo de nuevo.
watch(
  () => [activeTab.value, user.value?.id] as const,
  ([tab, userId]) => {
    if (tab === 'empleos' && userId) {
      fetchMyApplications().catch(() => {})
      fetchMyProfiles().catch(() => {})
    }
  },
  { immediate: true },
)

async function startApplying(job: Job) {
  if (!user.value) {
    // Sin sesión: se pide entrar y se vuelve a esta búsqueda.
    navigateTo(`/login?redirect=${encodeURIComponent(route.fullPath)}`)
    return
  }
  // Postularse exige el perfil de Candidato: si falta, se ofrece activarlo aquí
  // (un clic, sin aprobación) y se sigue al formulario.
  if (!(await ensureJobSeeker())) return
  applyingJob.value = job
  showApplyModal.value = true
}

function onApplied() {
  toast.success('Postulación enviada. Te avisamos cuando el empleador la revise.')
}

function isOwnJob(job: Job): boolean {
  const u = user.value
  if (!u) return false
  return u.id === job.employer.id
}

// ─── Acciones de dueño (pausar/eliminar inline, editar redirige a la página de gestión) ─
async function onToggleProductStatus(productId: string) {
  await toggleProductStatus(productId)
}
async function onEditProduct(productId: string) {
  await router.push({ path: '/menu', query: { edit: productId } })
}
async function onDeleteProduct(productId: string) {
  await confirm({
    title: 'Eliminar producto',
    message: '¿Estás seguro de eliminar este producto? Esta acción no se puede deshacer.',
    confirmText: 'Eliminar',
    variant: 'danger',
    onConfirm: async () => {
      try {
        await deleteProduct(productId)
        pLoadProducts()
      } catch (e: any) {
        return e?.message ?? 'Error al eliminar'
      }
    },
  })
}

async function onToggleServiceStatus(srv: CatalogService) {
  await confirm({
    title: srv.status === 'ACTIVE' ? 'Pausar servicio' : 'Activar servicio',
    message: `¿Estás seguro de que deseas ${srv.status === 'ACTIVE' ? 'pausar' : 'activar'} el servicio ${srv.name}?`,
    confirmText: srv.status === 'ACTIVE' ? 'Pausar' : 'Activar',
    onConfirm: async () => {
      try {
        await toggleServiceStatus(srv.id)
        sLoadServices()
      } catch (e: any) {
        return e?.message ?? 'Error al cambiar estado'
      }
    },
  })
}
async function onEditService(srv: CatalogService) {
  await router.push({ path: '/my-services', query: { edit: srv.id } })
}
async function onViewServiceMetrics(srv: CatalogService) {
  await router.push({ path: '/my-services', query: { metrics: srv.id } })
}
async function onDeleteService(srv: CatalogService) {
  await confirm({
    title: 'Eliminar servicio',
    message: `¿Estás seguro de eliminar ${srv.name}? Esta acción no se puede deshacer.`,
    confirmText: 'Eliminar',
    variant: 'danger',
    onConfirm: async () => {
      try {
        await deleteService(srv.id)
        sLoadServices()
      } catch (e: any) {
        return e?.message ?? 'Error al eliminar'
      }
    },
  })
}

async function onToggleJobStatus(job: Job) {
  await confirm({
    title: job.status === 'ACTIVE' ? 'Pausar empleo' : 'Activar empleo',
    message: `¿Estás seguro de que deseas ${job.status === 'ACTIVE' ? 'pausar' : 'activar'} el empleo ${job.title}?`,
    confirmText: job.status === 'ACTIVE' ? 'Pausar' : 'Activar',
    onConfirm: async () => {
      try {
        await updateJobStatus(job.id, { status: job.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' })
        jLoadJobs()
      } catch (e: any) {
        return e?.message ?? 'Error al cambiar estado'
      }
    },
  })
}
async function onEditJob(job: Job) {
  await router.push({ path: '/jobs', query: { edit: job.id } })
}
async function onDeleteJob(job: Job) {
  await confirm({
    title: 'Eliminar empleo',
    message: `¿Estás seguro de eliminar ${job.title}? Esta acción no se puede deshacer.`,
    confirmText: 'Eliminar',
    variant: 'danger',
    onConfirm: async () => {
      try {
        await deleteJob(job.id)
        jLoadJobs()
      } catch (e: any) {
        return e?.message ?? 'Error al eliminar'
      }
    },
  })
}

function openProduct(product: CatalogProduct) {
  selectedProduct.value = product
  addRecentlyViewed({
    type: 'producto',
    id: product.id,
    name: product.name,
    image: product.image,
    subtitle: product.commerce?.name,
    price: product.price,
  })
}
function openService(srv: CatalogService) {
  selectedService.value = srv
  if (!isOwnService(srv)) {
    trackServiceEvent(srv.id, 'VIEW')
  }
  addRecentlyViewed({
    type: 'servicio',
    id: srv.id,
    name: srv.name,
    image: srv.images?.[0] ?? null,
    subtitle: `${srv.user.firstName} ${srv.user.lastName}`,
    price: srv.price,
  })
}
function openJob(job: Job) {
  selectedJob.value = job
  addRecentlyViewed({
    type: 'empleo',
    id: job.id,
    name: job.title,
    subtitle: `${job.employer.firstName} ${job.employer.lastName}`,
    price: job.salaryMax ?? job.salaryMin ?? null,
  })
}
function openOrderModal(product: CatalogProduct) { orderProduct.value = product; showOrderModal.value = true; selectedProduct.value = null }
function onOrderSuccess() {
  orderToast.value = true
  setTimeout(() => { orderToast.value = false }, 4000)
}
function openServiceRequestModal(srv: CatalogService) {
  serviceRequestTarget.value = srv
  selectedService.value = null
  showServiceRequestModal.value = true
}
function onServiceRequestSuccess() {
  serviceToast.value = true
  setTimeout(() => { serviceToast.value = false }, 7000)
  // Trackear REQUEST (evento ya guardado como ServiceRequest en BD, pero registramos el evento también)
  if (serviceRequestTarget.value && !isOwnService(serviceRequestTarget.value)) {
    trackServiceEvent(serviceRequestTarget.value.id, 'REQUEST')
  }
}
function trackProfileVisit(srv: CatalogService) {
  if (!isOwnService(srv)) {
    trackServiceEvent(srv.id, 'PROFILE_VISIT')
  }
}

function handleScroll() { showScrollTop.value = window.scrollY > 400 }
function scrollToTop() { window.scrollTo({ top: 0, behavior: 'smooth' }) }

// Las categorías de producto son propias de cada ramo (Herramientas no tiene
// sentido junto a Arepas), así que solo se muestran dentro de un ramo o cuando
// ya hay una categoría elegida. En «Todo» la navegación son los ramos.
const showProductCategories = computed(() => !!pQuery.value.sector || !!pQuery.value.categoryName)

// ─── Tiendas cerca ───────────────────────────────────────────────────────────
// Solo al explorar: con texto escrito o en favoritos la tira estorba.
const { stores: nearbyStores, located: nearbyLocated } = useNearbyStores(computed(() => pQuery.value.sector))
const showNearbyStores = computed(() =>
  activeTab.value === 'productos' && !searchInput.value.trim() && !pShowFavoritesOnly.value,
)

const { suggestions: reorderSuggestions, reorderingId, load: loadReorder, reorder: reorderFromSuggestion } = useReorderSuggestions()
const showReorder = computed(() => showNearbyStores.value && isAuthenticated.value && reorderSuggestions.value.length > 0)

// Compartir la búsqueda actual por WhatsApp (texto y ramo; pestaña si no es productos).
const shareState = computed(() => ({ tab: activeTab.value, q: searchInput.value, sector: pQuery.value.sector }))
const canShareSearch = computed(() => hasSearchToShare(shareState.value) && !pShowFavoritesOnly.value)

// Búsquedas de productos sin resultado → demanda para Oportunidades (anónimo).
useUnmetSearchReport({
  term: searchInput,
  total: pTotal,
  loading: pLoading,
  filterCount: computed(() => pActiveChips.value.length),
  favoritesOnly: pShowFavoritesOnly,
  active: computed(() => activeTab.value === 'productos'),
})

// Lo mismo para servicios (Oportunidades es sobre todo de servicios): los filtros
// cuentan igual que en productos, donde el texto buscado ya es uno.
useUnmetSearchReport({
  term: searchInput,
  total: sTotal,
  loading: sLoading,
  filterCount: computed(() => 1 + [
    sQuery.value.categoryId, sQuery.value.userId, sQuery.value.priceMin, sQuery.value.priceMax,
    sQuery.value.modality, sQuery.value.minRating,
  ].filter(v => v !== null && v !== undefined && v !== '').length),
  favoritesOnly: ref(false),
  active: computed(() => activeTab.value === 'servicios'),
})

// ─── Lifecycle ────────────────────────────────────────────────────────────────
onMounted(async () => {
  if (isAuthenticated.value) loadReorder()
  window.addEventListener('scroll', handleScroll, { passive: true })
  pRestoreSector(typeof route.query.sector === 'string' ? route.query.sector : undefined)
  pSyncFavorites()
  await Promise.all([
    loadSearchTabs(),
    pLoadSectorCounts(),
    pLoadCategories(), pLoadCommerces(), pLoadProducts(),
    sLoadCategories(), sLoadProviders(), sLoadServices(),
    jLoadCategories(), jLoadJobs(),
    fetchRates(false, true),
  ])
  // Tab/búsqueda inicial desde query params (ej. al venir del buscador global)
  const tabFromQuery = typeof route.query.tab === 'string' ? route.query.tab : null
  const qFromQuery = typeof route.query.q === 'string' ? route.query.q : null

  if (tabFromQuery && searchTabs.value.some(t => t.key === tabFromQuery)) {
    activeTab.value = tabFromQuery
  } else if (searchTabs.value.length > 0) {
    // Set initial tab to first enabled tab from API (if loaded)
    activeTab.value = searchTabs.value[0].key
  }

  if (qFromQuery) {
    onSearchInputChange(qFromQuery)
  }

  // Enlace directo a un servicio (ej. «Volver a contratar»): abre su detalle.
  const serviceFromQuery = typeof route.query.service === 'string' ? route.query.service : null
  if (serviceFromQuery) {
    try {
      const { get } = useApi()
      const res = await get<{ data?: CatalogService } & Partial<CatalogService>>(`/services/catalog/${serviceFromQuery}`)
      const srv = (res.data ?? res) as CatalogService
      if (srv?.id) openService(srv)
    } catch {
      // servicio ya no disponible: se queda en el listado
    }
  }

  initialized.value = true
})

// Sincroniza tab + término de búsqueda en la URL para permitir compartir/refrescar
watch([activeTab, searchInput], ([tab, q]) => {
  if (!initialized.value) return
  router.replace({ query: { ...route.query, tab, q: q || undefined, service: undefined } })
})

onUnmounted(() => {
  window.removeEventListener('scroll', handleScroll)
})
</script>
