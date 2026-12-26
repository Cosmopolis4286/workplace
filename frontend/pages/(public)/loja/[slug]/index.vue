<template>
  <NuxtLayout :name="layout">
    <div class="store-themed max-w-5xl mx-auto px-4 py-6" :style="themeStyle">

      <!-- Loading skeleton -->
      <div v-if="loading" class="space-y-6">
        <div class="card-premium p-6 animate-pulse flex gap-6">
          <div class="h-24 w-24 rounded-2xl bg-gray-200 flex-shrink-0" />
          <div class="flex-1 space-y-3 pt-2">
            <div class="h-6 bg-gray-200 rounded w-48" />
            <div class="h-4 bg-gray-200 rounded w-32" />
          </div>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div v-for="i in 6" :key="i" class="card-premium p-3 animate-pulse">
            <div class="aspect-square bg-gray-200 rounded-xl mb-2" />
            <div class="h-4 bg-gray-200 rounded w-3/4 mb-1" />
            <div class="h-3 bg-gray-200 rounded w-1/2" />
          </div>
        </div>
      </div>

      <!-- No se pudo cargar (red / servidor): se puede reintentar -->
      <div v-else-if="loadFailed" class="card-premium p-12 text-center">
        <div class="text-5xl mb-4">📡</div>
        <h2 class="text-2xl font-bold text-gray-800 mb-2">No pudimos cargar la tienda</h2>
        <p class="text-gray-500 mb-6">Revisa tu conexión e inténtalo de nuevo.</p>
        <button
          class="inline-flex items-center gap-2 px-5 py-2.5 bg-workplace-red text-white rounded-xl font-semibold"
          @click="fetchStore"
        >
          Reintentar
        </button>
      </div>

      <!-- Not found -->
      <div v-else-if="error || !store" class="card-premium p-12 text-center">
        <div class="text-5xl mb-4">🏪</div>
        <h2 class="text-2xl font-bold text-gray-800 mb-2">Tienda no encontrada</h2>
        <p class="text-gray-500 mb-6">Esta tienda no existe o el link ya no está disponible.</p>
        <NuxtLink to="/" class="inline-flex items-center gap-2 px-5 py-2.5 bg-workplace-red text-white rounded-xl font-semibold">
          Volver al inicio
        </NuxtLink>
      </div>

      <template v-else>
        <!-- Barra del dueño: editar su tienda sin salir de aquí -->
        <div
          v-if="isOwner"
          class="mb-4 flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <p class="text-sm text-gray-700">
            <strong class="text-gray-900">Esta es tu tienda.</strong>
            <span v-if="store.isPublic === false" class="text-amber-700"> Está escondida: solo tú la ves.</span>
            <span v-else> Así la ven tus clientes.</span>
          </p>
          <div class="flex flex-wrap gap-2">
            <button
              v-if="store.isPublic === false"
              type="button"
              class="rounded-xl bg-green-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-green-700 disabled:opacity-60"
              :disabled="publishing"
              @click="publishNow"
            >
              {{ publishing ? 'Publicando…' : 'Publicar ahora' }}
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-xl bg-workplace-red px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700"
              @click="showEditor = true"
            >
              <Cog6ToothIcon class="h-4 w-4" />
              Personalizar mi tienda
            </button>
          </div>
        </div>
        <!-- Aviso del dueño (envíos gratis hoy, cerrado por feriado…) -->
        <div
          v-if="store.announcement"
          role="status"
          class="mb-4 flex items-start gap-2 rounded-xl bg-workplace-red px-4 py-3 text-sm font-semibold text-white shadow"
        >
          <span aria-hidden="true">📣</span>
          <span>{{ store.announcement }}</span>
        </div>
        <!-- ── Header de la tienda ─────────────────────────────────────── -->
        <div class="card-premium overflow-hidden mb-6">
          <div class="relative h-32 sm:h-40 bg-gradient-to-br from-workplace-red/80 to-red-800">
            <img v-if="coverSrc" :src="coverSrc" :alt="`Portada de ${store.name}`" fetchpriority="high" decoding="async" class="h-full w-full object-cover">
          </div>

          <div class="px-6 pb-6">
            <div class="flex flex-col sm:flex-row gap-4 items-start">
              <div class="flex-shrink-0 relative -mt-12">
                <div class="h-24 w-24 rounded-2xl overflow-hidden ring-4 ring-white shadow-xl bg-white">
                  <img v-if="avatarSrc" :src="avatarSrc" :alt="store.name" decoding="async" class="h-full w-full object-cover">
                  <div v-else class="h-full w-full bg-gradient-to-br from-workplace-red to-red-700 flex items-center justify-center">
                    <span class="text-2xl font-bold text-white">{{ initials }}</span>
                  </div>
                </div>
              </div>

              <div class="flex-1 pt-2 sm:pt-4">
                <div class="flex items-start justify-between gap-3">
                  <h1 class="text-2xl font-black text-gray-900">{{ store.name }}</h1>
                  <div class="flex flex-shrink-0 items-center gap-2">
                    <button
                      v-if="canFollow"
                      class="px-3 py-1.5 text-xs font-semibold rounded-xl border-2 transition-colors disabled:opacity-60"
                      :class="store.isFollowing
                        ? 'border-gray-200 text-gray-700 hover:border-red-300 hover:text-workplace-red'
                        : 'border-workplace-red bg-workplace-red text-white hover:bg-red-700'"
                      :disabled="followLoading"
                      :aria-pressed="!!store.isFollowing"
                      @click="toggleFollow"
                    >
                      {{ store.isFollowing ? 'Siguiendo' : 'Seguir' }}
                    </button>
                    <button
                      v-if="isOwner"
                      class="flex h-8 w-8 items-center justify-center rounded-xl border-2 border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors"
                      title="Personalizar mi tienda"
                      aria-label="Personalizar mi tienda"
                      @click="showEditor = true"
                    >
                      <Cog6ToothIcon class="h-4 w-4" />
                    </button>
                    <button
                      class="flex items-center gap-1.5 px-3 py-1.5 border-2 border-gray-200 text-gray-600 text-xs font-semibold rounded-xl hover:bg-gray-50 transition-colors"
                      @click="showShareModal = true"
                    >
                      <ShareIcon class="h-3.5 w-3.5" />
                      Compartir
                    </button>
                  </div>
                </div>
                <button
                  v-if="isAuthenticated"
                  class="text-xs text-gray-400 hover:text-red-600 hover:underline mt-1"
                  @click="reportTarget = { id: store.id }"
                >
                  Reportar este comercio
                </button>
                <p v-if="store.type" class="text-sm text-gray-500 mt-0.5">{{ store.type }}</p>
                <!-- Perfil = quién eres; esta página es la tienda (dónde compras). -->
                <NuxtLink
                  v-if="profileLink"
                  :to="profileLink.to"
                  class="inline-block text-sm text-workplace-red font-semibold hover:underline mt-0.5"
                >
                  {{ profileLink.label }}
                </NuxtLink>
                <TrustBadges :trust="store.trust" class="mt-2" />
                <p
                  v-if="freshness"
                  class="mt-2 text-xs"
                  :class="freshness.stale ? 'text-amber-700 bg-amber-50 rounded-lg px-2 py-1 inline-block' : 'text-gray-400'"
                >🕒 {{ freshness.text }}</p>
                <div class="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-sm text-gray-500">
                  <span v-if="store.avgRating" class="flex items-center gap-1 font-semibold text-gray-700">
                    <StarIcon class="h-4 w-4 text-amber-400" />
                    {{ store.avgRating.toFixed(1) }}
                    <span class="text-gray-400 font-normal">({{ store.reviewsCount }})</span>
                  </span>
                  <ReputationBadge entity-type="COMMERCE" :entity-id="store.id" />
                  <span v-if="store.followersCount" class="text-gray-500">{{ followersLabel(store.followersCount) }}</span>
                  <span v-if="store.address" class="flex items-center gap-1">
                    <MapPinIcon class="h-4 w-4" />
                    {{ store.address }}
                  </span>
                  <a
                    v-if="store.phone"
                    :href="`tel:${store.phone.replace(/[^+\d]/g, '')}`"
                    class="flex items-center gap-1 hover:underline"
                    @click="onContact"
                  >
                    <PhoneIcon class="h-4 w-4" />
                    {{ store.phone }}
                  </a>
                </div>

                <!-- Entrega y retiro: costo, tiempos y mínimo para envío gratis -->
                <ul v-if="deliveryChips.length" class="mt-3 flex flex-wrap gap-2" aria-label="Entrega y retiro">
                  <li
                    v-for="chip in deliveryChips"
                    :key="chip.key"
                    class="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700"
                  >
                    <span aria-hidden="true">{{ chip.icon }}</span>{{ chip.text }}
                  </li>
                </ul>

                <div v-if="openStatus" class="mt-3">
                  <button
                    type="button"
                    class="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold"
                    :class="openStatus.open ? 'bg-green-100 text-green-800' : 'bg-gray-200 text-gray-700'"
                    :aria-expanded="showHours"
                    @click="showHours = !showHours"
                  >
                    <span class="h-2 w-2 rounded-full" :class="openStatus.open ? 'bg-green-500' : 'bg-gray-400'" aria-hidden="true" />
                    {{ openStatus.label }}
                    <span aria-hidden="true">{{ showHours ? '▴' : '▾' }}</span>
                  </button>
                  <ul v-if="showHours && hoursRows.length" class="mt-2 space-y-0.5 text-sm text-gray-600">
                    <li v-for="row in hoursRows" :key="row.days" class="flex justify-between gap-4 max-w-xs">
                      <span>{{ row.days }}</span><span>{{ row.text }}</span>
                    </li>
                  </ul>
                </div>
                <p v-if="store.schedule" class="mt-3 text-sm text-gray-600 whitespace-pre-line">{{ store.schedule }}</p>
                <p v-if="store.description" class="mt-2 text-sm text-gray-700">{{ store.description }}</p>

                <div v-if="hasSocialLinks" class="flex flex-wrap gap-3 mt-3">
                  <a
                    v-for="link in socialLinksList"
                    :key="link.key"
                    :href="link.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="text-xs font-semibold text-workplace-red hover:underline"
                    @click="onContact"
                  >
                    {{ link.label }}
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- ── Catálogo (el mismo componente que usa el perfil) ───────── -->
        <StoreCatalog
          :key="store.id"
          ref="catalogRef"
          :commerce-id="store.id"
          :slug="slug"
          :settings="store.settings"
          :layout="store.catalogLayout"
          :grouping="store.catalogGrouping"
          @loaded="catalogProducts = $event"
        />

        <StoreReviews
          v-if="store.user.username"
          :key="`reviews-${store.id}`"
          :username="store.user.username"
          :store-name="store.name"
          :is-owner="isOwner"
        />
      </template>
    </div>

    <!-- ── Modal: Reportar comercio o producto ──────────────────────────── -->
    <ReportProblemModal
      v-if="reportTarget"
      :model-value="true"
      entity-type="COMMERCE"
      :entity-id="reportTarget.id"
      @update:model-value="reportTarget = null"
    />

    <StoreEditorModal v-if="isOwner" v-model="showEditor" :store-url="shareUrl" @saved="refreshStore" />

    <!-- ── Modal: Compartir ─────────────────────────────────────────────── -->
    <ShareStoreModal
      v-model="showShareModal"
      :url="shareUrl"
      :profile-url="profileShareUrl"
      :title="store?.name"
      :highlights="statusHighlights"
    />
  </NuxtLayout>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, nextTick } from 'vue'

// La página elige su propio layout (público o, con sesión, el del panel) con el
// <NuxtLayout> de arriba. Sin esto, app.vue la envolvía además en el layout por
// defecto y con sesión se veía el panel dentro del panel (doble menú y
// encabezado, como en la captura).
definePageMeta({ layout: false })
import { StarIcon, MapPinIcon, PhoneIcon, ShareIcon, Cog6ToothIcon } from '@heroicons/vue/24/outline'
import StoreEditorModal from '~/components/store/StoreEditorModal.vue'
import { useSettings } from '~/composables/commerce/useSettings'
import StoreCatalog from '~/components/catalog/StoreCatalog.vue'
import StoreReviews from '~/components/catalog/StoreReviews.vue'
import ShareStoreModal from '~/components/modals/ShareStoreModal.vue'
import { brandStyle } from '~/utils/storeTheme'
import ReportProblemModal from '~/components/modals/ReportProblemModal.vue'
import { useApi, ApiError } from '~/composables/core/useApi'
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import { useAuth } from '~/composables/auth/useAuth'
import { useCheckoutResume } from '~/composables/catalog/useCheckoutResume'
import { useDualPrice } from '~/composables/catalog/useDualPrice'
import { buildDeliveryChips } from '~/utils/storeDelivery'
import { followersLabel, nextFollowState } from '~/utils/storeFollow'
import { safeSessionStorage, trackStoreContact, trackStoreView } from '~/utils/storeViewTracking'
import { getOpenStatus, parseBusinessHours, weeklySummary } from '~/utils/businessHours'
import { catalogFreshnessLabel, type TrustSignals } from '~/utils/trust'
import TrustBadges from '~/components/common/TrustBadges.vue'

interface PublicStore {
  trust?: TrustSignals
  catalogUpdatedAt?: string | null
  catalogStale?: boolean
  id: string
  name: string
  type: string | null
  address: string | null
  phone: string | null
  email: string | null
  schedule: string | null
  businessHours?: unknown
  slug: string
  avgRating: number | null
  reviewsCount: number
  productCount: number
  description: string | null
  socialLinks: { instagram?: string; facebook?: string; whatsapp?: string; tiktok?: string } | null
  user: { username: string | null; avatar: string | null; coverImage: string | null }
  brandColor?: string | null
  announcement?: string | null
  catalogLayout?: string | null
  catalogGrouping?: string | null
  storeLogo?: string | null
  storeBanner?: string | null
  settings: { avgPrepTime: number | null; avgDeliveryTime: number | null; deliveryFee: number | null; freeDeliveryMinimum: number | null; currency?: string | null; deliveryZones?: { name: string; fee: number }[]; pickupEnabled?: boolean; platformDelivery?: boolean } | null
  isPublic?: boolean
  followersCount?: number
  isFollowing?: boolean
}

const route = useRoute()
const { get, post, del } = useApi()
const { getAssetUrl } = useAssetUrl()
const { isAuthenticated, user: currentUser } = useAuth()
const toast = useToast()
const config = useRuntimeConfig()

const layout = computed(() => isAuthenticated.value ? 'default' : 'public')

const slug = computed(() => String(route.params.slug ?? ''))

const store = ref<PublicStore | null>(null)
const freshness = computed(() => catalogFreshnessLabel(store.value?.catalogUpdatedAt, !!store.value?.catalogStale))
// Precio en la moneda del comercio y su equivalente ($ ↔ Bs) a la tasa vigente.
const { loadRate, primary: primaryPrice, secondary: secondaryPrice } = useDualPrice()
const storeCurrency = computed(() => store.value?.settings?.currency ?? 'USD')
const loading = ref(true)
// error = la tienda no existe / está oculta (404); loadFailed = no se pudo cargar
// (red o servidor) y se puede reintentar. Antes ambos mostraban "no encontrada".
const error = ref(false)
const loadFailed = ref(false)

const profileLink = computed(() => {
  const st = store.value
  if (!st) return null
  if (st.user.username) return { to: `/p/${st.user.username}`, label: 'Ver perfil →' }
  return null
})

// Seguir la tienda = seguir a su dueño. No se ofrece al propio dueño, ni en la
// vista previa de una tienda oculta.
const canFollow = computed(() => {
  const st = store.value
  if (!st?.user.username || st.isPublic === false) return false
  return !(isAuthenticated.value && currentUser.value?.username === st.user.username)
})
// El dueño ve la tienda con su barra de edición.
const isOwner = computed(() => {
  const username = store.value?.user.username
  return !!username && isAuthenticated.value && currentUser.value?.username === username
})
const showEditor = ref(false)
const publishing = ref(false)
const { saveCommerceInfo } = useSettings()

// Recarga la tienda sin el esqueleto de carga: tras editar se ve el resultado al instante.
async function refreshStore() {
  try {
    const res = await get<{ data: PublicStore }>(`/catalog/store/${encodeURIComponent(slug.value)}`)
    store.value = res.data
  } catch {
    // Si falla, se queda la versión anterior; el siguiente cambio vuelve a intentarlo.
  }
}
async function publishNow() {
  publishing.value = true
  try {
    if (await saveCommerceInfo({ isPublic: true })) await refreshStore()
  } finally {
    publishing.value = false
  }
}

const followLoading = ref(false)
async function toggleFollow() {
  const st = store.value
  if (!st?.user.username || followLoading.value) return
  // Sin sesión se pide iniciar sesión y se vuelve a esta tienda.
  if (!isAuthenticated.value) {
    await navigateTo(`/login?redirect=${encodeURIComponent(route.fullPath)}`)
    return
  }
  const wantFollow = !st.isFollowing
  const before = { isFollowing: !!st.isFollowing, followersCount: st.followersCount ?? 0 }
  Object.assign(st, nextFollowState(before, wantFollow)) // optimista
  followLoading.value = true
  try {
    const url = `/profiles/${encodeURIComponent(st.user.username)}/follow`
    if (wantFollow) await post(url, {})
    else await del(url)
  } catch (e) {
    // "Ya lo sigues" (409) deja el estado como está; cualquier otro error revierte.
    if (!(e instanceof ApiError && e.status === 409 && wantFollow)) {
      Object.assign(st, before)
      toast.error(wantFollow ? 'No se pudo seguir la tienda' : 'No se pudo dejar de seguir', 'Inténtalo de nuevo.')
    }
  } finally {
    followLoading.value = false
  }
}

// Logo y portada propios de la tienda; sin ellos, los del perfil del dueño.
const coverSrc = computed(() => getAssetUrl(store.value?.storeBanner || store.value?.user?.coverImage, { width: 960 }))
const avatarSrc = computed(() => getAssetUrl(store.value?.storeLogo || store.value?.user?.avatar, { width: 320 }))
const themeStyle = computed(() => brandStyle(store.value?.brandColor))
const initials = computed(() => (store.value?.name ?? '?').trim().charAt(0).toUpperCase())

const deliveryChips = computed(() =>
  buildDeliveryChips(store.value?.settings, (n: number) => primaryPrice(n, storeCurrency.value)),
)

// Horario estructurado: "Abierto ahora" se recalcula cada minuto.
const showHours = ref(false)
const nowTick = ref(new Date())
let hoursTimer: ReturnType<typeof setInterval> | null = null
onMounted(() => { hoursTimer = setInterval(() => { nowTick.value = new Date() }, 60_000) })
onBeforeUnmount(() => { if (hoursTimer) clearInterval(hoursTimer) })
const businessHours = computed(() => parseBusinessHours(store.value?.businessHours))
const openStatus = computed(() => getOpenStatus(businessHours.value, nowTick.value))
const hoursRows = computed(() => (businessHours.value ? weeklySummary(businessHours.value) : []))

const showShareModal = ref(false)
const reportTarget = ref<{ id: string } | null>(null)
const shareUrl = computed(() => `${config.public.siteUrl}/loja/${slug.value}`)
const profileShareUrl = computed(() => {
  const u = store.value?.user.username
  return u ? `${config.public.siteUrl}/p/${u}` : undefined
})
// Primeros 3 productos con precio, para la imagen del estado de WhatsApp.
const statusHighlights = computed(() =>
  catalogProducts.value.slice(0, 3).map((p: any) => ({
    name: String(p.name),
    price: primaryPrice(Number(p.price), storeCurrency.value),
  })),
)

// SEO/compartir: solo se completa una vez que el fetch resuelve (SPA sin
// SSR — no indexa a crawlers que no ejecutan JS, pero sí mejora el title
// tab y las OG tags al compartir el link por WhatsApp/redes).
useSeoMeta({
  title: () => store.value ? `${store.value.name} | WorkPlace` : 'Tienda | WorkPlace',
  description: () => store.value?.description || `Catálogo de ${store.value?.name ?? 'esta tienda'} en WorkPlace`,
  ogTitle: () => store.value?.name,
  ogDescription: () => store.value?.description || undefined,
  ogImage: () => avatarSrc.value || coverSrc.value || undefined,
  ogUrl: () => `${config.public.siteUrl}/loja/${slug.value}`,
})

import { safeSocialHref } from '~/utils/safeLink'
const SOCIAL_LABELS: Record<string, string> = {
  instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp', tiktok: 'TikTok',
}
const socialLinksList = computed(() => {
  const links = store.value?.socialLinks
  if (!links) return []
  return Object.entries(links)
    .map(([key, raw]) => ({ key, url: safeSocialHref(key, raw), label: SOCIAL_LABELS[key] ?? key }))
    .filter((l): l is { key: string; url: string; label: string } => !!l.url)
})
/** Cuenta (una vez por sesión) que alguien tocó un medio de contacto de la tienda. */
function onContact() {
  if (store.value?.isPublic === false) return
  void trackStoreContact({
    slug: slug.value,
    storage: safeSessionStorage(),
    send: (path, body) => post(path, body),
  })
}
const hasSocialLinks = computed(() => socialLinksList.value.length > 0)

// Cada carga lleva un número: si el visitante cambia de tienda mientras otra
// petición sigue en vuelo, la respuesta vieja se descarta en vez de pisar la nueva.
let storeRequestId = 0

async function fetchStore() {
  const myId = ++storeRequestId
  loading.value = true
  error.value = false
  loadFailed.value = false
  try {
    const res = await get<{ data: PublicStore }>(`/catalog/store/${encodeURIComponent(slug.value)}`)
    if (myId !== storeRequestId) return
    store.value = res.data
    // Una vista de la vista previa del dueño (tienda oculta) no cuenta.
    if (res.data.isPublic !== false) {
      void trackStoreView({
        slug: slug.value,
        storage: safeSessionStorage(),
        send: (path, body) => post(path, body),
      })
    }
  } catch (e) {
    if (myId !== storeRequestId) return
    store.value = null
    if (e instanceof ApiError && (e.status === 404 || e.status === 403)) error.value = true
    else loadFailed.value = true
  } finally {
    if (myId === storeRequestId) loading.value = false
  }
}

// ─── Catálogo de la tienda ─────────────────────────────────────────────────
// Lo carga StoreCatalog (compartido con el perfil); acá solo se guardan los
// productos para la imagen de compartir.
const catalogRef = ref<InstanceType<typeof StoreCatalog> | null>(null)
const catalogProducts = ref<any[]>([])
const { consumeCheckoutDraft } = useCheckoutResume()

// Redirect-and-resume: si el visitante llegó de /login tras haber intentado
// pedir sin sesión, reabre el modal con lo que ya había llenado.
async function resumeCheckoutIfNeeded() {
  if (route.query.intent !== 'checkout') return
  const draft = consumeCheckoutDraft()
  if (!draft || (draft.kind !== 'catalog-order' && draft.kind !== 'catalog-cart')) return
  await nextTick()
  await catalogRef.value?.resumeDraft(draft)
}

onMounted(async () => {
  loadRate()
  await fetchStore()
  await resumeCheckoutIfNeeded()
})

// Navegar de /loja/a a /loja/b en el cliente reutiliza esta página: sin esto se
// quedaba la tienda anterior (y sus modales/productos) hasta recargar.
watch(slug, async (next, prev) => {
  if (next === prev) return
  store.value = null
  catalogProducts.value = []
  showShareModal.value = false
  reportTarget.value = null
  await fetchStore()
})
</script>
