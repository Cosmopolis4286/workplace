<template>
  <div class="space-y-6">
    <PageHeader
      title="Mi tienda"
      description="Administra tu presencia comercial y profesional desde un solo lugar."
      :icon="BuildingStorefrontIcon"
    />

    <!-- Tu tienda en vivo: estado, enlace y el siguiente paso -->
    <section v-if="hasCommerce && commerce" class="card-premium overflow-hidden p-0">
      <div class="flex flex-col gap-4 p-6 sm:flex-row sm:items-center">
        <div class="h-16 w-16 flex-shrink-0 overflow-hidden rounded-2xl bg-gray-100 ring-1 ring-gray-200">
          <img v-if="logoSrc" :src="logoSrc" alt="" class="h-full w-full object-cover">
          <div v-else class="flex h-full w-full items-center justify-center text-2xl font-black text-gray-400">
            {{ (commerce.name || 'T').charAt(0).toUpperCase() }}
          </div>
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <h2 class="truncate text-lg font-bold text-gray-900">{{ commerce.name || 'Tu tienda' }}</h2>
            <span
              class="rounded-full px-2.5 py-0.5 text-xs font-semibold"
              :class="published ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'"
            >
              {{ published ? 'Publicada' : commerce.slug ? 'Oculta' : 'Sin publicar' }}
            </span>
          </div>
          <button
            v-if="storeUrl"
            type="button"
            class="mt-1 block max-w-full truncate text-left text-sm text-gray-600 hover:text-workplace-red"
            title="Copiar enlace"
            @click="copyUrl"
          >
            {{ copied ? '¡Enlace copiado!' : storeUrl }}
          </button>
          <p v-else class="mt-1 text-sm text-gray-500">
            Elige una dirección web y tus clientes podrán encontrar y compartir tu tienda.
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <template v-if="storeUrl">
            <a :href="storeUrl" target="_blank" rel="noopener" class="store-action">Ver como cliente</a>
            <button type="button" class="store-action" @click="tab = 'resumen'; scrollToShare()">Compartir / QR</button>
          </template>
          <NuxtLink v-else :to="BUSINESS_SETTINGS_LINK" class="store-action">Elegir dirección</NuxtLink>
        </div>
      </div>

      <!-- Publicar / ocultar sin salir de la página -->
      <div v-if="commerce.slug" class="flex items-center justify-between gap-3 border-t border-gray-100 bg-gray-50 px-6 py-3">
        <div class="min-w-0">
          <p class="text-sm font-semibold text-gray-800">Tienda visible al público</p>
          <p class="text-xs text-gray-500">{{ storeStatusText }}</p>
        </div>
        <button
          type="button"
          role="switch"
          :aria-checked="published"
          aria-label="Tienda visible al público"
          :disabled="togglingVisibility"
          class="relative h-6 w-11 flex-shrink-0 rounded-full transition-colors disabled:opacity-60"
          :class="published ? 'bg-green-500' : 'bg-gray-300'"
          @click="toggleVisibility"
        >
          <span class="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform" :class="published ? 'translate-x-5' : ''" />
        </button>
      </div>

      <!-- Siguiente paso -->
      <div class="border-t border-gray-100 px-6 py-4">
        <div v-if="next" class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div class="min-w-0 flex-1">
            <p class="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Siguiente paso · {{ doneCount }} de {{ checklist.length }} listo
            </p>
            <p class="mt-0.5 text-sm font-semibold text-gray-900">{{ next.label }}</p>
            <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100" role="progressbar" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100">
              <div class="h-full rounded-full bg-workplace-red transition-all" :style="{ width: `${progress}%` }" />
            </div>
          </div>
          <button v-if="next.action === 'publish'" type="button" class="store-action" :disabled="togglingVisibility" @click="toggleVisibility">
            Publicar ahora
          </button>
          <NuxtLink v-else-if="next.to" :to="next.to" class="store-action">Completar</NuxtLink>
        </div>
        <p v-else class="text-sm font-semibold text-green-700">✓ Tu tienda está lista para vender.</p>
        <details v-if="next" class="mt-3 text-sm">
          <summary class="cursor-pointer text-xs font-semibold text-gray-500 hover:text-gray-800">Ver toda la lista</summary>
          <ul class="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            <li v-for="item in checklist" :key="item.key" class="flex items-center gap-2">
              <span
                class="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-xs"
                :class="item.done ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-400'"
              >{{ item.done ? '✓' : '' }}</span>
              <NuxtLink v-if="!item.done && item.to" :to="item.to" class="font-medium text-workplace-red hover:underline">{{ item.label }}</NuxtLink>
              <span v-else :class="item.done ? 'text-gray-500' : 'text-gray-700'">{{ item.label }}</span>
            </li>
          </ul>
        </details>
      </div>
    </section>

    <!-- Pestañas: resumen, apariencia y rendimiento -->
    <div v-if="hasCommerce && commerce?.slug" class="flex gap-1 overflow-x-auto border-b border-gray-200" role="tablist">
      <button
        v-for="t in TABS"
        :key="t.key"
        type="button"
        role="tab"
        :aria-selected="tab === t.key"
        class="-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold transition-colors"
        :class="tab === t.key ? 'border-workplace-red text-workplace-red' : 'border-transparent text-gray-500 hover:text-gray-800'"
        @click="setTab(t.key)"
      >
        {{ t.label }}
      </button>
    </div>

    <template v-if="tab === 'resumen' || !(hasCommerce && commerce?.slug)">
      <PhoneVerificationNudge />
      <div class="grid grid-cols-1 gap-5 lg:grid-cols-5">
        <!-- Compartir: QR, cartel, WhatsApp -->
        <section v-if="hasCommerce && storeUrl" id="compartir" class="card-premium p-6 lg:col-span-3">
          <h2 class="text-lg font-bold text-gray-900">Comparte tu tienda</h2>
          <p class="mb-4 mt-1 text-sm text-gray-500">Pon el QR en tu local, en tus empaques o mándalo por WhatsApp.</p>
          <StoreShareKit :url="storeUrl" :profile-url="profileUrl" :title="commerce?.name" :brand="brandHex" />
        </section>

        <div class="space-y-5" :class="hasCommerce && storeUrl ? 'lg:col-span-2' : 'lg:col-span-5'">
          <WantedFeedCard v-if="hasCommerce" />
          <StockNoticeCard v-if="hasCommerce" />
          <!-- Resumen de rendimiento -->
          <section v-if="hasCommerce && commerce?.slug && stats" class="card-premium p-6">
            <div class="flex items-center justify-between">
              <h2 class="text-lg font-bold text-gray-900">Últimos {{ stats.days }} días</h2>
              <button type="button" class="text-xs font-semibold text-workplace-red hover:underline" @click="setTab('rendimiento')">Ver detalle</button>
            </div>
            <dl class="mt-3 grid grid-cols-3 gap-2">
              <div v-for="m in statCards" :key="m.key" class="rounded-xl bg-gray-50 p-3">
                <dt class="truncate text-xs text-gray-500">{{ m.label }}</dt>
                <dd class="text-xl font-black text-gray-900">{{ m.value }}</dd>
              </div>
            </dl>
            <p v-if="stats.totals.storeViews === 0" class="mt-3 text-xs text-gray-500">Aún no hay visitas: comparte tu QR para empezar.</p>
          </section>

          <!-- Accesos rápidos: solo lo que el plan y el rubro incluyen -->
          <section v-if="quickLinks.length" class="card-premium p-6">
            <h2 class="text-lg font-bold text-gray-900">{{ hasCommerce ? 'Gestiona tu negocio' : 'Perfil profesional' }}</h2>
            <div class="mt-3 flex flex-wrap gap-2">
              <NuxtLink v-for="l in quickLinks" :key="l.to" :to="l.to" class="store-action">{{ l.label }}</NuxtLink>
            </div>
          </section>

          <!-- Un comercio que también presta servicios: si su cuenta no lo incluye, se explica cómo pedirlo -->
          <section v-if="hasCommerce && !hasProfessionalProfile && modulesReady && !hasModule('services')" class="card-premium p-6">
            <div class="flex items-center gap-3">
              <div class="rounded-xl bg-blue-50 p-3 text-blue-700"><BriefcaseIcon class="h-6 w-6" /></div>
              <div>
                <h2 class="text-lg font-bold text-gray-900">¿También prestas servicios?</h2>
                <p class="text-sm text-gray-500">Publica servicios y recibe solicitudes desde tu negocio</p>
              </div>
            </div>
            <p class="mb-4 mt-3 text-sm text-gray-600">
              Tu cuenta todavía no incluye el módulo de Servicios. Mira por qué y pide a un administrador que lo active.
            </p>
            <NuxtLink to="/modules?module=services" class="store-action">Ver cómo activarlo</NuxtLink>
          </section>

          <!-- Dónde se ve el catálogo, en una línea -->
          <section v-if="hasCommerce && commerce?.slug" class="card-premium p-6">
            <h2 class="text-sm font-bold text-gray-900">Dónde se ve tu catálogo</h2>
            <p class="mt-1 text-sm" :class="catalogInProfile ? 'text-green-700' : 'text-gray-500'">{{ catalogInProfileText }}</p>
            <NuxtLink v-if="username" :to="`/p/${username}`" class="mt-2 inline-flex text-sm font-semibold text-workplace-red hover:underline">
              Ver mi perfil público
            </NuxtLink>
          </section>
        </div>
      </div>
    </template>

    <StoreAppearance v-if="hasCommerce && commerce?.slug && tab === 'apariencia'" :store-url="storeUrl" />

    <!-- Visitas y pedidos: cuánta gente llega a la tienda y cuánta pide -->
    <section v-if="tab === 'rendimiento'" class="card-premium p-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-lg font-bold text-gray-900">Rendimiento de tu tienda</h2>
        <div class="inline-flex rounded-lg bg-gray-100 p-0.5" role="group" aria-label="Periodo">
          <button
            v-for="p in STATS_PERIODS"
            :key="p.days"
            type="button"
            class="rounded-md px-3 py-1 text-xs font-semibold transition-colors"
            :class="statsDays === p.days ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800'"
            :aria-pressed="statsDays === p.days"
            @click="setStatsDays(p.days)"
          >
            {{ p.label }}
          </button>
        </div>
      </div>
      <p v-if="statsFailed" class="mt-3 text-sm text-gray-500">No pudimos cargar las estadísticas ahora.</p>
      <template v-else-if="stats">
        <dl class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div v-for="m in statCards" :key="m.key" class="rounded-xl bg-gray-50 p-3">
            <dt class="text-xs text-gray-500">{{ m.label }}</dt>
            <dd class="flex items-baseline gap-2">
              <span class="text-2xl font-black text-gray-900">{{ m.value }}</span>
              <span
                v-if="m.delta"
                class="text-xs font-semibold"
                :class="{
                  'text-green-600': m.delta.dir === 'up' || m.delta.dir === 'new',
                  'text-red-600': m.delta.dir === 'down',
                  'text-gray-500': m.delta.dir === 'flat',
                }"
                :title="`Frente a los ${stats.days} días anteriores`"
              >
                {{ m.delta.dir === 'up' ? '▲' : m.delta.dir === 'down' ? '▼' : '' }} {{ m.delta.label }}
              </span>
            </dd>
          </div>
        </dl>
        <p class="mt-2 text-xs text-gray-500">
          {{ conversionText(stats.conversionPct) }}. Los cambios comparan con los {{ stats.days }} días anteriores.
        </p>

        <div
          class="mt-4 flex h-20 items-end gap-0.5"
          role="img"
          :aria-label="`Visitas por día: ${stats.totals.storeViews} en ${stats.days} días`"
        >
          <div
            v-for="d in stats.series"
            :key="d.day"
            class="min-h-[2px] flex-1 rounded-t"
            :class="d.orders > 0 ? 'bg-green-500/80' : 'bg-workplace-red/70'"
            :style="{ height: `${Math.max(2, (d.storeViews / maxDaily) * 100)}%` }"
            :title="`${d.day}: ${d.storeViews} visitas${d.orders ? `, ${d.orders} pedido(s)` : ''}`"
          />
        </div>
        <p class="mt-1 text-xs text-gray-400"><span class="text-green-600">■</span> Días con pedidos</p>

        <div v-if="stats.topViewed.length || stats.topSold.length" class="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div v-if="stats.topViewed.length">
            <h3 class="text-sm font-semibold text-gray-800">Más vistos</h3>
            <ol class="mt-2 space-y-1.5">
              <li v-for="(p, i) in stats.topViewed" :key="p.productId" class="flex items-center justify-between gap-3 text-sm">
                <span class="truncate text-gray-700">{{ i + 1 }}. {{ p.name }}</span>
                <span class="shrink-0 text-xs text-gray-500">{{ p.count }} vistas</span>
              </li>
            </ol>
          </div>
          <div v-if="stats.topSold.length">
            <h3 class="text-sm font-semibold text-gray-800">Más pedidos</h3>
            <ol class="mt-2 space-y-1.5">
              <li v-for="(p, i) in stats.topSold" :key="p.productId" class="flex items-center justify-between gap-3 text-sm">
                <span class="truncate text-gray-700">{{ i + 1 }}. {{ p.name }}</span>
                <span class="shrink-0 text-xs text-gray-500">{{ p.count }} u.</span>
              </li>
            </ol>
          </div>
        </div>
        <p v-if="stats.topViewed.length && stats.topSold.length === 0" class="mt-3 text-xs text-gray-500">
          Tienen visitas pero nadie ha pedido todavía: revisa precios, fotos y descripción de los más vistos.
        </p>

        <p v-if="stats.totals.storeViews === 0" class="mt-3 text-sm text-gray-500">
          Aún no hay visitas. Comparte el enlace de tu tienda para empezar.
        </p>
        <p v-else class="mt-3 text-xs text-gray-500">
          Tus propias visitas no se cuentan. Solo guardamos cuántas visitas hubo por día y por producto, nunca quién las hizo.
        </p>
      </template>
    </section>


    <p v-if="!hasCommerce && !hasProfessionalProfile" class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
      Tu cuenta todavía no tiene un perfil comercial o profesional activo. Puedes revisar las opciones disponibles en
      <NuxtLink to="/pricing" class="font-semibold underline">Planes y Precios</NuxtLink>.
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { BuildingStorefrontIcon, BriefcaseIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import StoreShareKit from '~/components/store/StoreShareKit.vue'
import StockNoticeCard from '~/components/store/StockNoticeCard.vue'
import WantedFeedCard from '~/components/store/WantedFeedCard.vue'
import PhoneVerificationNudge from '~/components/profile/PhoneVerificationNudge.vue'
import StoreAppearance from '~/components/store/StoreAppearance.vue'
import { useSettings } from '~/composables/commerce/useSettings'
import { useModules } from '~/composables/commerce/useModules'
import { STATS_PERIODS, conversionText, storeDelta } from '~/utils/storeStats'
import { BRAND_COLORS } from '~/utils/storeTheme'
import { BUSINESS_SETTINGS_LINK, buildChecklist, nextStep, progressPct } from '~/utils/storeChecklist'

definePageMeta({ middleware: 'auth' })
useHead({ title: 'Mi tienda — WorkPlace' })

const { user } = useAuth()
const { hasCapability } = useProfileContext()
const { can } = usePermissions()

const hasCommerce = computed(() => hasCapability('HAS_COMMERCE'))
const hasProfessionalProfile = computed(() => hasCapability('HAS_PROFESSIONAL_PROFILE'))
const username = computed(() => user.value?.username ?? '')

// Un acceso solo se ofrece si el módulo está en el plan/rubro Y hay permiso:
// antes bastaba el permiso y el enlace llevaba a una pantalla bloqueada.
const { hasModule, loadModules } = useModules()
const canUse = (module: string, permission: string) => hasModule(module) && can(permission)

const { commerce, loadSettings, saveCommerceInfo } = useSettings()
const copied = ref(false)

const storeUrl = computed(() => {
  const slug = commerce.value?.slug
  return slug && import.meta.client ? `${window.location.origin}/loja/${slug}` : ''
})
const profileUrl = computed(() =>
  username.value && import.meta.client ? `${window.location.origin}/p/${username.value}` : undefined
)
const published = computed(() => !!commerce.value?.slug && commerce.value?.isPublic !== false)

// Qué se ve y dónde: la tienda manda. Con la tienda oculta o sin dirección no
// hay catálogo en ningún lado; con ella publicada, el perfil lo muestra solo si
// el dueño dejó activa la sección "Catálogo" de su perfil.
const showCatalogInProfile = ref(true)
const catalogInProfile = computed(() => published.value && showCatalogInProfile.value)
const storeStatusText = computed(() => {
  if (published.value) return 'Publicada: la ven y le pueden pedir desde su dirección web y desde tu perfil.'
  if (commerce.value?.slug) return 'Oculta: nadie la ve ni puede pedir (ni en el perfil ni en la búsqueda). Solo tú la previsualizas.'
  return 'Sin publicar: elige una dirección web y publícala para que aparezca.'
})
const catalogInProfileText = computed(() => {
  if (!published.value) return 'Tu catálogo no aparece en el perfil porque la tienda no está publicada.'
  return showCatalogInProfile.value
    ? 'Tu catálogo aparece en una pestaña de tu perfil.'
    : 'Tu catálogo está oculto en el perfil (puedes activarlo en tu perfil, en Ajustes).'
})

const checklist = computed(() =>
  buildChecklist({
    slug: commerce.value?.slug,
    description: commerce.value?.description,
    address: commerce.value?.address,
    phone: commerce.value?.phone,
    latitude: commerce.value?.latitude,
    longitude: commerce.value?.longitude,
    isPublic: commerce.value?.isPublic,
    productCount: productCount.value,
  }),
)
const doneCount = computed(() => checklist.value.filter((i) => i.done).length)
const next = computed(() => nextStep(checklist.value))
const progress = computed(() => progressPct(checklist.value))

const brandHex = computed(() => BRAND_COLORS.find((k) => k.key === commerce.value?.brandColor)?.main)
const { getAssetUrl } = useAssetUrl()
const logoSrc = computed(() => {
  const raw = commerce.value?.storeLogo || user.value?.avatar
  return raw ? getAssetUrl(raw) : ''
})

// Publicar / ocultar la tienda sin salir de la página.
const togglingVisibility = ref(false)
async function toggleVisibility() {
  if (!commerce.value || togglingVisibility.value) return
  togglingVisibility.value = true
  try {
    await saveCommerceInfo({ isPublic: !published.value })
  } finally {
    togglingVisibility.value = false
  }
}

// Pestañas (?tab=): se puede enlazar directo a una.
type TabKey = 'resumen' | 'apariencia' | 'rendimiento'
const TABS: { key: TabKey; label: string }[] = [
  { key: 'resumen', label: 'Resumen' },
  { key: 'apariencia', label: 'Apariencia' },
  { key: 'rendimiento', label: 'Rendimiento' },
]
const route = useRoute()
const router = useRouter()
const initialTab = String(route.query.tab ?? '')
const tab = ref<TabKey>(TABS.some((t) => t.key === initialTab) ? (initialTab as TabKey) : 'resumen')
function setTab(key: TabKey) {
  tab.value = key
  router.replace({ query: { ...route.query, tab: key === 'resumen' ? undefined : key } })
}
function scrollToShare() {
  nextTick(() => document.getElementById('compartir')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
}

// Accesos a otras pantallas: solo los que el plan, el rubro y los permisos permiten.
const quickLinks = computed(() => {
  const links: { to: string; label: string }[] = []
  if (hasCommerce.value) {
    if (canUse('menu', 'menu:view')) links.push({ to: '/menu', label: 'Productos' })
    if (canUse('inventory', 'inventory:view')) links.push({ to: '/inventory', label: 'Inventario' })
    if (canUse('orders', 'orders:view')) links.push({ to: '/orders', label: 'Pedidos' })
    if (canUse('orders', 'sales:view')) links.push({ to: '/sales', label: 'Ventas' })
  }
  if (hasProfessionalProfile.value || (hasCommerce.value && modulesReady.value && hasModule('services'))) {
    if (canUse('services', 'services:view')) links.push({ to: '/my-services', label: 'Mis servicios' })
    if (canUse('service_requests', 'service_requests:view')) links.push({ to: '/service-requests', label: 'Solicitudes' })
  }
  return links
})

// Productos públicos: los cuenta la tienda pública (los mismos que ve un cliente).
const productCount = ref(0)
async function loadProductCount() {
  const slug = commerce.value?.slug
  if (!slug) return
  try {
    const { get } = useApi()
    const res = await get<{ data: { productCount: number } }>(`/catalog/store/${encodeURIComponent(slug)}`)
    productCount.value = res.data?.productCount ?? 0
  } catch {
    productCount.value = 0
  }
}

async function copyUrl() {
  try {
    await navigator.clipboard.writeText(storeUrl.value)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch {
    // Sin permiso de portapapeles: el enlace queda visible para copiarlo a mano.
  }
}

// Si el catálogo se muestra en el perfil lo decide profileSettings.showCatalog.
async function loadProfileSettings() {
  if (!username.value) return
  try {
    const { get } = useApi()
    const res = await get<{ profileSettings?: { showCatalog?: boolean } }>(`/profiles/${encodeURIComponent(username.value)}`)
    showCatalogInProfile.value = res.profileSettings?.showCatalog ?? true
  } catch {
    showCatalogInProfile.value = true
  }
}

// Rendimiento de la tienda: visitas, pedidos y rankings del periodo elegido.
interface StoreStats {
  days: number
  series: { day: string; storeViews: number; productViews: number; orders: number }[]
  totals: { storeViews: number; productViews: number; orders: number }
  previous: { storeViews: number; productViews: number; orders: number }
  conversionPct: number | null
  topViewed: { productId: string; name: string; count: number }[]
  topSold: { productId: string; name: string; count: number }[]
}
const stats = ref<StoreStats | null>(null)
const statsFailed = ref(false)
const statsDays = ref<number>(30)
const maxDaily = computed(() => Math.max(1, ...(stats.value?.series.map((d) => d.storeViews) ?? [1])))
const statCards = computed(() => {
  const s = stats.value
  if (!s) return []
  return [
    { key: 'storeViews', label: 'Visitas a la tienda', value: s.totals.storeViews, delta: storeDelta(s.totals.storeViews, s.previous.storeViews) },
    { key: 'productViews', label: 'Vistas de productos', value: s.totals.productViews, delta: storeDelta(s.totals.productViews, s.previous.productViews) },
    { key: 'orders', label: 'Pedidos', value: s.totals.orders, delta: storeDelta(s.totals.orders, s.previous.orders) },
  ]
})
// Una respuesta vieja no pisa la del periodo recién elegido.
let statsRequest = 0
async function loadStats() {
  if (!commerce.value?.slug) return
  const mine = ++statsRequest
  try {
    const { get } = useApi()
    const res = await get<{ data: StoreStats }>(`/catalog/my-store/stats?days=${statsDays.value}`)
    if (mine !== statsRequest) return
    stats.value = res.data
    statsFailed.value = false
  } catch {
    if (mine === statsRequest) statsFailed.value = true
  }
}
function setStatsDays(days: number) {
  if (statsDays.value === days) return
  statsDays.value = days
  loadStats()
}

// Hasta que carga el plan, hasModule() dice "no": sin esto la tarjeta de
// «¿También prestas servicios?» parpadearía a quien sí lo tiene.
const modulesReady = ref(false)

onMounted(async () => {
  await Promise.all([loadModules(), hasCommerce.value ? loadSettings() : Promise.resolve()])
  modulesReady.value = true
  await Promise.all([loadProductCount(), loadProfileSettings(), loadStats()])
})
</script>
