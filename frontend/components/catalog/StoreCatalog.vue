<template>
  <div>
    <!-- Búsqueda, categorías y orden: solo cuando el catálogo es lo bastante grande -->
    <div v-if="showFilters" class="mb-4 space-y-3">
      <div class="flex flex-col sm:flex-row gap-2">
        <div class="relative flex-1">
          <input
            v-model="searchInput"
            type="search"
            maxlength="80"
            placeholder="Buscar en esta tienda…"
            aria-label="Buscar productos en esta tienda"
            class="w-full rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-red-200"
          >
        </div>
        <select
          v-model="sort"
          aria-label="Ordenar productos"
          class="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-red-200"
        >
          <option v-for="o in SORT_OPTIONS" :key="o.value" :value="o.value">{{ o.label }}</option>
        </select>
      </div>
      <div v-if="categories.length > 1 && !sectionsMode" class="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Categorías">
        <button
          class="flex-shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors"
          :class="category === '' ? 'bg-workplace-red text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'"
          @click="category = ''"
        >
          Todo
        </button>
        <button
          v-for="c in categories"
          :key="c.id"
          class="flex-shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors"
          :class="category === c.name ? 'bg-workplace-red text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'"
          @click="category = category === c.name ? '' : c.name"
        >
          {{ c.name }} <span class="opacity-70">{{ c.productCount }}</span>
        </button>
      </div>
    </div>

    <div v-if="loading && products.length === 0" class="grid grid-cols-2 sm:grid-cols-3 gap-3">
      <div v-for="i in 6" :key="i" class="card-premium p-3 animate-pulse">
        <div class="aspect-square bg-gray-200 rounded-xl mb-2" />
        <div class="h-4 bg-gray-200 rounded w-3/4 mb-1" />
        <div class="h-3 bg-gray-200 rounded w-1/2" />
      </div>
    </div>

    <div v-else-if="products.length === 0" class="card-premium text-center py-16 text-gray-400">
      <div class="text-5xl mb-3">{{ hasFilters ? '🔍' : '🛍️' }}</div>
      <p class="font-medium">{{ hasFilters ? 'Sin resultados para tu búsqueda' : 'Sin productos disponibles' }}</p>
      <button
        v-if="hasFilters"
        class="mt-3 rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
        @click="clearFilters"
      >
        Quitar filtros
      </button>
    </div>

    <template v-else>
      <!-- Destacados del dueño (solo con el catálogo completo a la vista) -->
      <section v-if="featuredProducts.length && !hasFilters" class="mb-6" aria-label="Destacados">
        <h2 class="mb-3 text-sm font-bold text-gray-800">★ Destacados</h2>
        <div :class="gridClass">
          <StoreProductCard
            v-for="product in featuredProducts"
            :key="`f-${product.id}`"
            :product="product"
            :layout="layout"
            :slug="slug"
            :currency="currency"
            :can-report="isAuthenticated"
            @open="openOrderModal"
            @add="addToOrder($event)"
            @report="reportProductId = $event.id"
          />
        </div>
      </section>

      <section v-for="group in groups" :key="group.name" class="mb-6 last:mb-0">
        <h2 v-if="group.name" class="mb-3 text-base font-bold text-gray-900">{{ group.name }}</h2>
        <div :class="gridClass">
          <StoreProductCard
            v-for="product in group.items"
            :key="product.id"
            :product="product"
            :layout="layout"
            :slug="slug"
            :currency="currency"
            :can-report="isAuthenticated"
            :hide-category="!!group.name"
            show-featured-badge
            @open="openOrderModal"
            @add="addToOrder($event)"
            @report="reportProductId = $event.id"
          />
        </div>
      </section>
    </template>

    <div v-if="products.length < total" class="mt-6 text-center">
      <button
        class="px-6 py-2.5 border-2 border-gray-200 text-gray-600 rounded-xl font-medium hover:bg-gray-50 transition-colors"
        :disabled="loading"
        @click="fetchProducts(page + 1)"
      >
        <span v-if="loading" class="inline-block h-4 w-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin mr-2" />
        Cargar más
      </button>
    </div>

    <Teleport to="body">
      <Transition enter-active-class="duration-300 ease-out" enter-from-class="opacity-0 translate-y-4" enter-to-class="opacity-100 translate-y-0" leave-active-class="duration-200 ease-in" leave-from-class="opacity-100" leave-to-class="opacity-0">
        <div v-if="toast" class="fixed bottom-6 left-1/2 -translate-x-1/2 z-[300] bg-green-600 text-white px-5 py-3 rounded-2xl shadow-xl text-sm font-semibold">
          {{ toast }}
        </div>
      </Transition>
    </Teleport>

    <CatalogOrderModal
      ref="orderModalRef"
      v-model="showOrderModal"
      :product="orderTarget"
      :currency="currency"
      :delivery="delivery"
      @success="onOrderSuccess"
      @add-to-cart="onAddToCart"
    />

    <!-- Pedido con varios productos (carrito de esta tienda) -->
    <CatalogOrderModal
      ref="cartModalRef"
      v-model="showCart"
      :product="null"
      :lines="cart.lines.value"
      :commerce-id="commerceId"
      :commerce-name="commerceName"
      :currency="currency"
      :delivery="delivery"
      @success="onCartOrderSuccess"
      @set-quantity="cart.setQuantity"
      @remove-line="cart.remove"
    />

    <!-- Barra del pedido: visible mientras haya productos en el carrito -->
    <Transition
      enter-active-class="duration-200 ease-out"
      enter-from-class="opacity-0 translate-y-4"
      enter-to-class="opacity-100 translate-y-0"
      leave-active-class="duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0 translate-y-4"
    >
      <div
        v-if="!cart.isEmpty.value && !showCart && !showOrderModal"
        class="fixed inset-x-0 bottom-0 z-40 px-4 pb-4 pt-2"
        style="padding-bottom: max(1rem, env(safe-area-inset-bottom))"
      >
        <button
          class="mx-auto flex w-full max-w-md items-center justify-between gap-3 rounded-2xl bg-workplace-red px-5 py-3.5 text-white shadow-xl shadow-red-900/20 active:scale-[0.98]"
          @click="showCart = true"
        >
          <span class="flex items-center gap-2 text-sm font-bold">
            <span class="flex h-6 min-w-6 items-center justify-center rounded-full bg-white/25 px-1.5 text-xs">{{ cart.count.value }}</span>
            Ver mi pedido
          </span>
          <span class="text-sm font-black">{{ primaryPrice(cart.total.value, currency) }}</span>
        </button>
      </div>
    </Transition>

    <ReportProblemModal
      v-if="reportProductId"
      :model-value="true"
      entity-type="PRODUCT"
      :entity-id="reportProductId"
      @update:model-value="reportProductId = null"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, toRef, watch } from 'vue'
import CatalogOrderModal from '~/components/modals/CatalogOrderModal.vue'
import ReportProblemModal from '~/components/modals/ReportProblemModal.vue'
import { useApi } from '~/composables/core/useApi'
import { useAuth } from '~/composables/auth/useAuth'
import { useDualPrice } from '~/composables/catalog/useDualPrice'
import { buildStoreCatalogQuery, hasStoreCatalogFilters } from '~/utils/storeCatalogQuery'
import { useStoreCart } from '~/composables/catalog/useStoreCart'
import StoreProductCard from '~/components/catalog/StoreProductCard.vue'
import { groupByCategory, normalizeGrouping, normalizeLayout } from '~/utils/storeTheme'

// El catálogo de un comercio, igual en la tienda (/loja/:slug) y en la pestaña
// "Catálogo" del perfil: misma moneda, mismo precio en dos monedas, mismas
// zonas de entrega y retiro, mismo pedido y mismos reportes. Antes el perfil
// tenía su propia copia que formateaba "$" fijo y abría el pedido sin
// moneda ni entrega.
interface StoreSettings {
  freeDeliveryMinimum?: number | null
  currency?: string | null
  deliveryZones?: { name: string; fee: number }[]
  pickupEnabled?: boolean
}

const props = defineProps<{
  commerceId: string
  // Ajustes del comercio (moneda y entrega). Si no se pasan y hay `slug`, se
  // leen de la tienda.
  settings?: StoreSettings | null
  slug?: string | null
  // Estilo que eligió el dueño (ver utils/storeTheme.ts).
  layout?: string | null
  grouping?: string | null
}>()

const emit = defineEmits<{ loaded: [products: any[]] }>()

const { get } = useApi()
const { isAuthenticated } = useAuth()
const { loadRate, primary: primaryPrice } = useDualPrice()

const fetchedSettings = ref<StoreSettings | null>(null)
const effective = computed<StoreSettings | null>(() => props.settings ?? fetchedSettings.value)
const currency = computed(() => effective.value?.currency ?? 'USD')
const delivery = computed(() => {
  const st = effective.value
  if (!st) return null
  return {
    zones: (st.deliveryZones ?? []) as { name: string; fee: number }[],
    pickupEnabled: st.pickupEnabled !== false,
    freeDeliveryMinimum: Number(st.freeDeliveryMinimum ?? 0),
  }
})

// ─── Estilo elegido por el dueño ───────────────────────────────────────────
const layout = computed(() => normalizeLayout(props.layout))
const sectionsMode = computed(() => normalizeGrouping(props.grouping) === 'sections')
const gridClass = computed(() => ({
  grid: 'grid grid-cols-2 sm:grid-cols-3 gap-3',
  large: 'grid grid-cols-1 sm:grid-cols-2 gap-4',
  list: 'space-y-3',
})[layout.value])

const products = ref<any[]>([])
const featuredProducts = ref<any[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const showOrderModal = ref(false)
const orderTarget = ref<any>(null)
const orderModalRef = ref<InstanceType<typeof CatalogOrderModal> | null>(null)
const reportProductId = ref<string | null>(null)
const toast = ref('')

// ─── Carrito (pedido con varios productos) ─────────────────────────────────
// Un carrito por tienda, guardado en el navegador. El backend ya aceptaba
// varios productos por pedido; solo faltaba poder armarlo.
const cart = useStoreCart(toRef(props, 'commerceId'))
const showCart = ref(false)
const cartModalRef = ref<InstanceType<typeof CatalogOrderModal> | null>(null)
const commerceName = computed(() => products.value[0]?.commerce?.name ?? '')

function showToast(msg: string, ms = 2500) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, ms)
}
function addToOrder(product: any, quantity = 1) {
  cart.add(product, quantity)
  showToast(`${product.name} agregado al pedido`)
}
function onAddToCart(product: any, quantity: number) {
  addToOrder(product, quantity)
}
function onCartOrderSuccess() {
  cart.clear()
  showCart.value = false
  onOrderSuccess()
}
// Si se vacía el pedido con el modal abierto, no queda nada que confirmar.
watch(() => cart.isEmpty.value, (empty) => { if (empty) showCart.value = false })

// ─── Búsqueda, categorías y orden ───────────────────────────────────────────
// El backend ya filtra por texto, categoría y orden; solo faltaba exponerlo.
const SORT_OPTIONS = [
  { value: '', label: 'Orden de la tienda' },
  { value: 'newest', label: 'Novedades' },
  { value: 'best_seller', label: 'Más vendidos' },
  { value: 'price_asc', label: 'Menor precio' },
  { value: 'price_desc', label: 'Mayor precio' },
  { value: 'name', label: 'Nombre (A–Z)' },
]
interface CatalogCategory { id: string; name: string; productCount: number }

const searchInput = ref('')
const search = ref('') // valor ya "estabilizado" (debounce)
const category = ref('')
const sort = ref('')
const categories = ref<CatalogCategory[]>([])
// Tamaño del catálogo sin filtros: decide si vale la pena mostrar los controles
// (en una tienda de 3 productos solo estorban).
const catalogSize = ref(0)

const filters = computed(() => ({ search: search.value, category: category.value, sort: sort.value }))
const hasFilters = computed(() => hasStoreCatalogFilters(filters.value))
// Por secciones solo con el catálogo completo; al buscar o filtrar, lista simple.
const groups = computed(() =>
  sectionsMode.value && !search.value && !category.value
    ? groupByCategory(products.value)
    : [{ name: '', items: products.value }],
)
const showFilters = computed(() => hasFilters.value || catalogSize.value > 8)

let searchTimer: ReturnType<typeof setTimeout> | null = null
watch(searchInput, (v) => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => { search.value = v.trim() }, 350)
})
watch([search, category, sort], () => fetchProducts(1))

function clearFilters() {
  if (searchTimer) clearTimeout(searchTimer)
  searchInput.value = ''
  search.value = ''
  category.value = ''
  sort.value = ''
}

async function fetchCategories() {
  if (!props.commerceId) return
  try {
    const res = await get<{ data: CatalogCategory[] }>(
      `/catalog/categories?commerceId=${encodeURIComponent(props.commerceId)}`,
    )
    categories.value = res.data
  } catch {
    categories.value = [] // sin categorías la tienda sigue funcionando
  }
}

// Cada carga lleva un número: si se escribe rápido o se cambia de filtro con
// una petición en vuelo, la respuesta vieja se descarta.
let productsRequestId = 0

async function fetchProducts(p = 1) {
  if (!props.commerceId) return
  const myId = ++productsRequestId
  loading.value = true
  try {
    const query = buildStoreCatalogQuery(props.commerceId, p, filters.value, sectionsMode.value ? 40 : 12)
    const res = await get<{ data: any[]; total: number }>(`/catalog/products?${query}`)
    if (myId !== productsRequestId) return
    if (p === 1) products.value = res.data
    else products.value.push(...res.data)
    total.value = res.total
    page.value = p
    if (!hasFilters.value) {
      catalogSize.value = res.total
      // Solo el catálogo completo alimenta la imagen de compartir de la tienda.
      emit('loaded', products.value)
    }
  } finally {
    if (myId === productsRequestId) loading.value = false
  }
}

// Los destacados no dependen de los filtros: se piden una vez por tienda.
async function fetchFeatured() {
  if (!props.commerceId) return
  try {
    const res = await get<{ data: any[] }>(
      `/catalog/products?commerceId=${encodeURIComponent(props.commerceId)}&featured=true&limit=6`,
    )
    featuredProducts.value = res.data
  } catch {
    featuredProducts.value = [] // sin destacados la tienda sigue funcionando
  }
}

async function fetchSettings() {
  if (props.settings || !props.slug) return
  try {
    const res = await get<{ data: { settings: StoreSettings | null } }>(`/catalog/store/${encodeURIComponent(props.slug)}`)
    fetchedSettings.value = res.data.settings
  } catch {
    // Sin ajustes se usan los valores por defecto (USD, sin zonas).
  }
}

// Con la tienda conocida, el producto tiene su propia página (/loja/:slug/p/:id);
// sin ella (pestaña del perfil) se abre el pedido directo.
function productPath(product: any) {
  return `/loja/${props.slug}/p/${product.id}`
}
function openOrderModal(product: any) {
  if (props.slug) {
    navigateTo(productPath(product))
    return
  }
  orderTarget.value = product
  showOrderModal.value = true
}

function onOrderSuccess() {
  toast.value = '¡Pedido enviado! El comercio te contactará pronto.'
  setTimeout(() => { toast.value = '' }, 4000)
}

// Reabre el pedido que el visitante había empezado antes de ir a /login
// (ver composables/catalog/useCheckoutResume.ts).
async function resumeDraft(draft: { kind?: string; productId?: string; form: any }) {
  if (draft.kind === 'catalog-cart') {
    // El carrito ya vive en el navegador; solo se reabre con el formulario lleno.
    if (cart.isEmpty.value) return
    showCart.value = true
    await nextTick()
    cartModalRef.value?.applyDraftForm(draft.form)
    return
  }
  if (!draft.productId) return
  try {
    const res = await get<{ data: any }>(`/catalog/products/${draft.productId}`)
    orderTarget.value = res.data
    showOrderModal.value = true
    await nextTick()
    orderModalRef.value?.applyDraftForm(draft.form)
  } catch {
    // Producto ya no disponible: no interrumpe la carga normal.
  }
}

watch(() => props.commerceId, () => {
  catalogSize.value = 0
  clearFilters()
  fetchCategories()
  fetchFeatured()
  fetchProducts(1)
})
onMounted(() => {
  loadRate()
  fetchSettings()
  fetchCategories()
  fetchFeatured()
  fetchProducts(1)
})

onBeforeUnmount(() => { if (searchTimer) clearTimeout(searchTimer) })

defineExpose({ resumeDraft, products })
</script>
