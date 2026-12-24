<template>
  <NuxtLayout :name="layout">
    <div class="store-themed max-w-5xl mx-auto px-4 py-6" :style="themeStyle">
      <nav v-if="store" class="mb-4 flex items-center justify-between gap-3 text-sm text-gray-500" aria-label="Ruta">
        <NuxtLink :to="`/loja/${slug}`" class="hover:text-workplace-red hover:underline">← {{ store.name }}</NuxtLink>
        <!-- Solo el dueño: lleva al formulario de este producto en /menu -->
        <NuxtLink
          v-if="isOwner && product"
          :to="`/menu?edit=${product.id}`"
          class="inline-flex items-center gap-1.5 rounded-xl border-2 border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
        >
          <PencilSquareIcon class="h-4 w-4" />
          Editar este producto
        </NuxtLink>
      </nav>

      <div v-if="loading" class="card-premium p-6 animate-pulse grid gap-6 md:grid-cols-2">
        <div class="aspect-square rounded-2xl bg-gray-200" />
        <div class="space-y-3 pt-2">
          <div class="h-7 bg-gray-200 rounded w-3/4" />
          <div class="h-6 bg-gray-200 rounded w-1/3" />
          <div class="h-20 bg-gray-200 rounded" />
        </div>
      </div>

      <div v-else-if="loadFailed" class="card-premium p-12 text-center">
        <div class="text-5xl mb-4">📡</div>
        <h2 class="text-2xl font-bold text-gray-800 mb-2">No pudimos cargar el producto</h2>
        <p class="text-gray-500 mb-6">Revisa tu conexión e inténtalo de nuevo.</p>
        <button class="inline-flex items-center gap-2 px-5 py-2.5 bg-workplace-red text-white rounded-xl font-semibold" @click="load">
          Reintentar
        </button>
      </div>

      <div v-else-if="notFound || !product" class="card-premium p-12 text-center">
        <div class="text-5xl mb-4">🛍️</div>
        <h2 class="text-2xl font-bold text-gray-800 mb-2">Producto no disponible</h2>
        <p class="text-gray-500 mb-6">Este producto ya no está a la venta o el enlace no es correcto.</p>
        <NuxtLink :to="`/loja/${slug}`" class="inline-flex items-center gap-2 px-5 py-2.5 bg-workplace-red text-white rounded-xl font-semibold">
          Ver la tienda
        </NuxtLink>
      </div>

      <template v-else>
        <article class="card-premium overflow-hidden">
          <div class="grid md:grid-cols-2">
            <div class="aspect-square bg-gray-100">
              <img
                v-if="imageSrc"
                :src="imageSrc"
                :alt="product.name"
                fetchpriority="high"
                decoding="async"
                class="h-full w-full object-cover"
              >
              <div v-else class="h-full w-full flex items-center justify-center text-6xl text-gray-300" aria-hidden="true">🛍️</div>
            </div>

            <div class="p-6 flex flex-col">
              <p v-if="product.category?.name" class="text-xs font-semibold uppercase tracking-wide text-gray-400">
                {{ product.category.name }}
              </p>
              <h1 class="mt-1 text-2xl font-black text-gray-900">{{ product.name }}</h1>

              <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-500">
                <NuxtLink :to="`/loja/${slug}`" class="font-semibold text-workplace-red hover:underline">{{ product.commerce.name }}</NuxtLink>
                <span v-if="product.commerce.user.rating" class="flex items-center gap-1 font-semibold text-gray-700">
                  <StarIcon class="h-4 w-4 text-amber-400" />
                  {{ Number(product.commerce.user.rating).toFixed(1) }}
                  <span class="text-gray-400 font-normal">({{ product.commerce.user.reviewsCount }})</span>
                </span>
              </div>

              <p class="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span class="text-3xl font-black text-red-600">{{ primaryPrice(price, currency) }}</span>
                <span v-if="oldPrice !== null" class="text-lg text-gray-400 line-through">{{ primaryPrice(oldPrice, currency) }}</span>
                <span v-if="offPercent" class="rounded-full bg-green-100 px-2.5 py-0.5 text-sm font-bold text-green-700">-{{ offPercent }}%</span>
              </p>
              <p v-if="secondaryPrice(price, currency)" class="text-sm text-gray-500">{{ secondaryPrice(price, currency) }}</p>
              <p v-if="product.unit && product.unit !== 'unidad'" class="text-xs text-gray-400">por {{ product.unit }}</p>

              <p v-if="product.description" class="mt-4 text-sm text-gray-700 whitespace-pre-line">{{ product.description }}</p>

              <ul v-if="facts.length" class="mt-4 flex flex-wrap gap-2">
                <li v-for="f in facts" :key="f" class="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700">{{ f }}</li>
              </ul>

              <dl v-if="product.ingredients?.length || product.allergens?.length" class="mt-4 space-y-2 text-sm">
                <div v-if="product.ingredients?.length">
                  <dt class="font-semibold text-gray-800">Ingredientes</dt>
                  <dd class="text-gray-600">{{ product.ingredients.join(', ') }}</dd>
                </div>
                <div v-if="product.allergens?.length">
                  <dt class="font-semibold text-gray-800">Alérgenos</dt>
                  <dd class="text-gray-600">{{ product.allergens.join(', ') }}</dd>
                </div>
              </dl>

              <div v-if="product.isBundle && product.bundleItems?.length" class="mt-4">
                <h2 class="text-sm font-semibold text-gray-800">Incluye</h2>
                <ul class="mt-1 space-y-0.5 text-sm text-gray-600">
                  <li v-for="b in product.bundleItems" :key="b.componentProduct.id">{{ b.quantity }} × {{ b.componentProduct.name }}</li>
                </ul>
              </div>

              <div class="mt-6 flex flex-wrap gap-3 md:mt-auto md:pt-6">
                <button
                  class="flex-1 min-w-[10rem] rounded-xl bg-workplace-red px-5 py-3 font-bold text-white hover:bg-red-700"
                  @click="showOrderModal = true"
                >
                  Pedir ahora
                </button>
                <button
                  class="flex-1 min-w-[10rem] rounded-xl border-2 border-gray-200 px-5 py-3 font-semibold text-gray-700 hover:bg-gray-50"
                  @click="addToOrder()"
                >
                  Agregar al pedido
                </button>
                <button
                  class="rounded-xl border-2 border-gray-200 px-4 py-3 text-gray-600 hover:bg-gray-50"
                  aria-label="Compartir producto"
                  @click="share"
                >
                  <ShareIcon class="h-5 w-5" />
                </button>
              </div>
              <p v-if="cartCount > 0" class="mt-3 text-sm text-gray-600">
                Tienes {{ cartCount }} {{ cartCount === 1 ? 'producto' : 'productos' }} en tu pedido.
                <NuxtLink :to="`/loja/${slug}`" class="font-semibold text-workplace-red hover:underline">Verlo en la tienda</NuxtLink>
              </p>
            </div>
          </div>
        </article>

        <section v-if="related.length" class="mt-8">
          <h2 class="mb-3 text-lg font-bold text-gray-900">Más de {{ product.commerce.name }}</h2>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <NuxtLink
              v-for="r in related"
              :key="r.id"
              :to="`/loja/${slug}/p/${r.id}`"
              class="card-premium overflow-hidden hover:shadow-lg transition-shadow"
            >
              <div class="aspect-square bg-gray-100">
                <img v-if="r.image" loading="lazy" decoding="async" :src="getAssetUrl(r.image, { width: 320 }) ?? undefined" :alt="r.name" class="h-full w-full object-cover">
              </div>
              <div class="p-3">
                <p class="font-semibold text-gray-900 text-sm line-clamp-1">{{ r.name }}</p>
                <p class="text-red-600 font-black text-sm">{{ primaryPrice(Number(r.price), currency) }}</p>
              </div>
            </NuxtLink>
          </div>
        </section>
      </template>
    </div>

    <CatalogOrderModal
      ref="orderModalRef"
      v-model="showOrderModal"
      :product="orderProduct"
      :currency="currency"
      :delivery="delivery"
      @success="onOrderSuccess"
      @add-to-cart="(_p, q) => addToOrder(q)"
    />

    <Teleport to="body">
      <div v-if="toast" class="fixed bottom-6 left-1/2 -translate-x-1/2 z-[300] bg-green-600 text-white px-5 py-3 rounded-2xl shadow-xl text-sm font-semibold" role="status">
        {{ toast }}
      </div>
    </Teleport>
  </NuxtLayout>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { shareLink } from '~/utils/nativeFile'
import { StarIcon, ShareIcon, PencilSquareIcon } from '@heroicons/vue/24/outline'
import CatalogOrderModal from '~/components/modals/CatalogOrderModal.vue'
import { useApi, ApiError } from '~/composables/core/useApi'
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import { useAuth } from '~/composables/auth/useAuth'
import { useDualPrice } from '~/composables/catalog/useDualPrice'
import { useStoreCart } from '~/composables/catalog/useStoreCart'
import { useCheckoutResume } from '~/composables/catalog/useCheckoutResume'
import { discountPercent, previousPrice } from '~/utils/promo'
import { brandStyle } from '~/utils/storeTheme'
import { safeSessionStorage, trackStoreView } from '~/utils/storeViewTracking'
import type { CatalogProduct } from '~/composables/catalog/useCatalog'

// Misma regla que /loja/:slug: la página elige su layout (público o el del panel).
definePageMeta({ layout: false })

interface ProductDetail {
  id: string
  name: string
  description: string | null
  price: number | string
  compareAtPrice?: number | string | null
  image: string | null
  preparationTime: number | null
  calories: number | null
  unit: string | null
  ingredients: string[]
  allergens: string[]
  isBundle: boolean
  bundleItems?: { quantity: number; componentProduct: { id: string; name: string } }[]
  category: { id: string; name: string } | null
  commerce: {
    id: string
    name: string
    slug: string | null
    brandColor?: string | null
    settings?: { currency?: string | null } | null
    user: { username: string | null; rating: number | null; reviewsCount: number }
  }
}
interface StoreSettings {
  currency?: string | null
  freeDeliveryMinimum?: number | null
  deliveryZones?: { name: string; fee: number }[]
  pickupEnabled?: boolean
}

const route = useRoute()
const config = useRuntimeConfig()
const themeStyle = computed(() => brandStyle(product.value?.commerce?.brandColor))
const { get, post } = useApi()
const { getAssetUrl } = useAssetUrl()
const { isAuthenticated, user: currentUser } = useAuth()
const { loadRate, primary: primaryPrice, secondary: secondaryPrice } = useDualPrice()
const { consumeCheckoutDraft } = useCheckoutResume()

const layout = computed(() => isAuthenticated.value ? 'default' : 'public')

// El dueño de la tienda ve un acceso directo para editar el producto.
const isOwner = computed(() => {
  const owner = product.value?.commerce?.user?.username
  return !!owner && isAuthenticated.value && currentUser.value?.username === owner
})
const slug = computed(() => String(route.params.slug ?? ''))
const id = computed(() => String(route.params.id ?? ''))

const product = ref<ProductDetail | null>(null)
const store = ref<{ name: string; settings: StoreSettings | null } | null>(null)
const related = ref<any[]>([])
const loading = ref(true)
const notFound = ref(false)
const loadFailed = ref(false)
const showOrderModal = ref(false)
const orderModalRef = ref<InstanceType<typeof CatalogOrderModal> | null>(null)
const toast = ref('')

// El modal de pedido tipa el producto del catálogo; el detalle trae los mismos campos.
const orderProduct = computed(() => product.value as unknown as CatalogProduct | null)
const price = computed(() => Number(product.value?.price ?? 0))
const oldPrice = computed(() => previousPrice(product.value?.price, product.value?.compareAtPrice))
const offPercent = computed(() => discountPercent(product.value?.price, product.value?.compareAtPrice))
const currency = computed(() => store.value?.settings?.currency ?? product.value?.commerce.settings?.currency ?? 'USD')
const imageSrc = computed(() => getAssetUrl(product.value?.image, { width: 960 }))
const delivery = computed(() => {
  const st = store.value?.settings
  if (!st) return null
  return {
    zones: (st.deliveryZones ?? []) as { name: string; fee: number }[],
    pickupEnabled: st.pickupEnabled !== false,
    freeDeliveryMinimum: Number(st.freeDeliveryMinimum ?? 0),
  }
})
const facts = computed(() => {
  const p = product.value
  if (!p) return []
  return [
    p.preparationTime ? `⏱ ${p.preparationTime} min` : '',
    p.calories ? `🔥 ${p.calories} kcal` : '',
  ].filter(Boolean)
})

// Carrito de la tienda (el mismo que usa /loja/:slug, guardado en el navegador).
const commerceId = computed(() => product.value?.commerce.id ?? '')
const cart = useStoreCart(commerceId)
const cartCount = computed(() => cart.count.value)

function showToast(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 2500)
}
function addToOrder(quantity = 1) {
  if (!product.value) return
  cart.add(product.value, typeof quantity === 'number' ? quantity : 1)
  showToast('Agregado al pedido')
}
function onOrderSuccess() {
  showToast('¡Pedido enviado! El comercio te contactará pronto.')
}

const productUrl = computed(() => `${config.public.siteUrl}/loja/${slug.value}/p/${id.value}`)
async function share() {
  if (!product.value) return
  // Hoja nativa en la APK/navegadores que la tienen; si no, copia el enlace.
  // Cancelar la hoja no es un error.
  const outcome = await shareLink({ title: product.value.name, url: productUrl.value })
  if (outcome === 'copied') showToast('Enlace copiado')
}

useSeoMeta({
  title: () => product.value ? `${product.value.name} · ${product.value.commerce.name} | WorkPlace` : 'Producto | WorkPlace',
  description: () => product.value?.description || (product.value ? `${product.value.name} en ${product.value.commerce.name}` : undefined),
  ogTitle: () => product.value?.name,
  ogDescription: () => product.value?.description || undefined,
  ogImage: () => imageSrc.value || undefined,
  ogUrl: () => productUrl.value,
})

let requestId = 0
async function load() {
  const myId = ++requestId
  loading.value = true
  notFound.value = false
  loadFailed.value = false
  try {
    const res = await get<{ data: ProductDetail }>(`/catalog/products/${encodeURIComponent(id.value)}`)
    if (myId !== requestId) return
    // El producto debe ser de la tienda de la URL (evita enlaces cruzados).
    if (String(res.data.commerce.slug ?? '').toLowerCase() !== slug.value.toLowerCase()) {
      product.value = null
      notFound.value = true
      return
    }
    product.value = res.data
    void trackStoreView({
      slug: slug.value,
      productId: res.data.id,
      storage: safeSessionStorage(),
      send: (path, body) => post(path, body),
    })
    // Ajustes de entrega y más productos: opcionales, no bloquean la página.
    const [storeRes, relatedRes] = await Promise.allSettled([
      get<{ data: { name: string; settings: StoreSettings | null } }>(`/catalog/store/${encodeURIComponent(slug.value)}`),
      get<{ data: any[] }>(`/catalog/products?commerceId=${encodeURIComponent(res.data.commerce.id)}&limit=7`),
    ])
    if (myId !== requestId) return
    if (storeRes.status === 'fulfilled') store.value = storeRes.value.data
    if (relatedRes.status === 'fulfilled') related.value = relatedRes.value.data.filter(p => p.id !== res.data.id).slice(0, 6)
  } catch (e) {
    if (myId !== requestId) return
    product.value = null
    if (e instanceof ApiError && (e.status === 404 || e.status === 403)) notFound.value = true
    else loadFailed.value = true
  } finally {
    if (myId === requestId) loading.value = false
  }
}

// Si el visitante volvió de /login tras intentar pedir, se reabre el pedido
// con lo que ya había llenado.
async function resumeCheckoutIfNeeded() {
  if (route.query.intent !== 'checkout' || !product.value) return
  const draft = consumeCheckoutDraft()
  if (!draft || draft.kind !== 'catalog-order' || draft.productId !== product.value.id) return
  showOrderModal.value = true
  await nextTick()
  orderModalRef.value?.applyDraftForm(draft.form)
}

onMounted(async () => {
  loadRate()
  await load()
  await resumeCheckoutIfNeeded()
})
watch([slug, id], () => {
  product.value = null
  related.value = []
  showOrderModal.value = false
  load()
})
</script>
