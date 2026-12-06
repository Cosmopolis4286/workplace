<template>
  <div>
    <div v-if="loading && products.length === 0" class="grid grid-cols-2 sm:grid-cols-3 gap-3">
      <div v-for="i in 6" :key="i" class="card-premium p-3 animate-pulse">
        <div class="aspect-square bg-gray-200 rounded-xl mb-2" />
        <div class="h-4 bg-gray-200 rounded w-3/4 mb-1" />
        <div class="h-3 bg-gray-200 rounded w-1/2" />
      </div>
    </div>

    <div v-else-if="products.length === 0" class="card-premium text-center py-16 text-gray-400">
      <div class="text-5xl mb-3">🛍️</div>
      <p class="font-medium">Sin productos disponibles</p>
    </div>

    <div v-else class="grid grid-cols-2 sm:grid-cols-3 gap-3">
      <div
        v-for="product in products"
        :key="product.id"
        class="card-premium overflow-hidden cursor-pointer hover:shadow-lg transition-all group"
        @click="openOrderModal(product)"
      >
        <div class="aspect-square bg-gray-100 relative overflow-hidden">
          <img
            v-if="product.image"
            :src="getAssetUrl(product.image) ?? undefined"
            :alt="product.name"
            class="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
          >
          <div v-else class="h-full w-full flex items-center justify-center">
            <svg class="w-12 h-12 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
          <div class="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            <span class="bg-white text-red-600 font-bold text-xs px-3 py-1.5 rounded-full shadow">Pedir</span>
          </div>
        </div>
        <div class="p-3">
          <p class="font-semibold text-gray-900 text-sm line-clamp-1">{{ product.name }}</p>
          <p class="text-red-600 font-black text-sm mt-0.5">{{ primaryPrice(Number(product.price), currency) }}</p>
          <p v-if="secondaryPrice(Number(product.price), currency)" class="text-[11px] text-gray-500">
            {{ secondaryPrice(Number(product.price), currency) }}
          </p>
          <p v-if="product.category?.name" class="text-xs text-gray-400 mt-0.5">{{ product.category.name }}</p>
          <button
            v-if="isAuthenticated"
            class="text-[11px] text-gray-400 hover:text-red-600 hover:underline mt-1"
            @click.stop="reportProductId = product.id"
          >
            Reportar
          </button>
        </div>
      </div>
    </div>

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
    />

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
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import CatalogOrderModal from '~/components/modals/CatalogOrderModal.vue'
import ReportProblemModal from '~/components/modals/ReportProblemModal.vue'
import { useApi } from '~/composables/core/useApi'
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import { useAuth } from '~/composables/auth/useAuth'
import { useDualPrice } from '~/composables/catalog/useDualPrice'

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
}>()

const emit = defineEmits<{ loaded: [products: any[]] }>()

const { get } = useApi()
const { getAssetUrl } = useAssetUrl()
const { isAuthenticated } = useAuth()
const { loadRate, primary: primaryPrice, secondary: secondaryPrice } = useDualPrice()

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

const products = ref<any[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const showOrderModal = ref(false)
const orderTarget = ref<any>(null)
const orderModalRef = ref<InstanceType<typeof CatalogOrderModal> | null>(null)
const reportProductId = ref<string | null>(null)
const toast = ref('')

async function fetchProducts(p = 1) {
  if (!props.commerceId) return
  loading.value = true
  try {
    const res = await get<{ data: any[]; total: number }>(
      `/catalog/products?commerceId=${encodeURIComponent(props.commerceId)}&limit=12&page=${p}`,
    )
    if (p === 1) products.value = res.data
    else products.value.push(...res.data)
    total.value = res.total
    page.value = p
    emit('loaded', products.value)
  } finally {
    loading.value = false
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

function openOrderModal(product: any) {
  orderTarget.value = product
  showOrderModal.value = true
}

function onOrderSuccess() {
  toast.value = '¡Pedido enviado! El comercio te contactará pronto.'
  setTimeout(() => { toast.value = '' }, 4000)
}

// Reabre el pedido que el visitante había empezado antes de ir a /login
// (ver composables/catalog/useCheckoutResume.ts).
async function resumeDraft(draft: { productId: string; form: any }) {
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

watch(() => props.commerceId, () => fetchProducts(1))
onMounted(() => {
  loadRate()
  fetchSettings()
  fetchProducts(1)
})

defineExpose({ resumeDraft, products })
</script>
