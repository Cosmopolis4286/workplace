<template>
  <div class="space-y-8">
    <PageHeader
      title="Mi tienda"
      description="Administra tu presencia comercial y profesional desde un solo lugar."
      :icon="BuildingStorefrontIcon"
    />

    <!-- Tu tienda en vivo: lo que ve un cliente, y qué falta para que venda -->
    <section v-if="hasCommerce && commerce" class="card-premium p-6">
      <div class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <h2 class="text-lg font-bold text-gray-900">Tu tienda en vivo</h2>
            <span
              class="rounded-full px-2.5 py-0.5 text-xs font-semibold"
              :class="published ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'"
            >
              {{ published ? 'Publicada' : commerce.slug ? 'Oculta' : 'Sin publicar' }}
            </span>
          </div>
          <p v-if="storeUrl" class="mt-2 break-all text-sm text-gray-600">{{ storeUrl }}</p>
          <p v-else class="mt-2 text-sm text-gray-500">
            Elige una dirección web para tu tienda y tus clientes podrán encontrarla y compartirla.
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <template v-if="storeUrl">
            <button class="store-action" @click="copyUrl">{{ copied ? '¡Copiado!' : 'Copiar enlace' }}</button>
            <button class="store-action" @click="showShare = true">Compartir</button>
            <a :href="storeUrl" target="_blank" rel="noopener" class="store-action">Ver como cliente</a>
          </template>
          <NuxtLink v-else to="/settings" class="store-action">Elegir dirección</NuxtLink>
        </div>
      </div>

      <div class="mt-5 border-t border-gray-100 pt-5">
        <div class="mb-3 flex items-center justify-between">
          <p class="text-sm font-semibold text-gray-800">Para que tu tienda venda</p>
          <p class="text-xs text-gray-500">{{ doneCount }} de {{ checklist.length }} listo</p>
        </div>
        <div class="mb-4 h-1.5 overflow-hidden rounded-full bg-gray-100">
          <div class="h-full rounded-full bg-workplace-red transition-all" :style="{ width: `${(doneCount / checklist.length) * 100}%` }" />
        </div>
        <ul class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <li v-for="item in checklist" :key="item.label" class="flex items-center gap-2 text-sm">
            <span
              class="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-xs"
              :class="item.done ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-400'"
            >{{ item.done ? '✓' : '' }}</span>
            <NuxtLink v-if="!item.done" :to="item.to" class="font-medium text-workplace-red hover:underline">{{ item.label }}</NuxtLink>
            <span v-else class="text-gray-500">{{ item.label }}</span>
          </li>
        </ul>
      </div>

      <ShareStoreModal v-if="storeUrl" v-model="showShare" :url="storeUrl" :profile-url="profileUrl" :title="commerce.name" />
    </section>

    <!-- Visitas y pedidos: cuánta gente llega a la tienda y cuánta pide -->
    <section v-if="hasCommerce && commerce?.slug" class="card-premium p-6">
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

    <!-- Cómo se ve la tienda: color, fotos, aviso y estilo del catálogo -->
    <StoreAppearance v-if="hasCommerce && commerce?.slug" :store-url="storeUrl" />

    <section class="grid grid-cols-1 gap-5 md:grid-cols-2">
      <article v-if="hasCommerce" class="card-premium p-6">
        <div class="mb-4 flex items-center gap-3">
          <div class="rounded-xl bg-red-50 p-3 text-workplace-red">
            <BuildingStorefrontIcon class="h-6 w-6" />
          </div>
          <div>
            <h2 class="text-lg font-bold text-gray-900">Tienda comercial</h2>
            <p class="text-sm text-gray-500">Productos, inventario y pedidos</p>
          </div>
        </div>
        <p class="mb-5 text-sm text-gray-600">
          Gestiona el catálogo y las operaciones de tu comercio. Solo ves los accesos que tu plan y tu rubro incluyen.
        </p>
        <div class="flex flex-wrap gap-2">
          <NuxtLink v-if="canUse('menu', 'menu:view')" to="/menu" class="store-action">Productos</NuxtLink>
          <NuxtLink v-if="canUse('inventory', 'inventory:view')" to="/inventory" class="store-action">Inventario</NuxtLink>
          <NuxtLink v-if="canUse('orders', 'orders:view')" to="/orders" class="store-action">Pedidos</NuxtLink>
          <NuxtLink v-if="canUse('orders', 'sales:view')" to="/sales" class="store-action">Ventas</NuxtLink>
        </div>
      </article>

      <article v-if="hasProfessionalProfile || (hasCommerce && modulesReady && hasModule('services'))" class="card-premium p-6">
        <div class="mb-4 flex items-center gap-3">
          <div class="rounded-xl bg-blue-50 p-3 text-blue-700">
            <BriefcaseIcon class="h-6 w-6" />
          </div>
          <div>
            <h2 class="text-lg font-bold text-gray-900">{{ hasProfessionalProfile ? 'Perfil profesional' : 'Servicios de tu negocio' }}</h2>
            <p class="text-sm text-gray-500">Servicios, solicitudes y reputación</p>
          </div>
        </div>
        <p class="mb-5 text-sm text-gray-600">
          Administra tus servicios y atiende las solicitudes de tus clientes sin mezclar esta información con el catálogo comercial.
        </p>
        <div class="flex flex-wrap gap-2">
          <NuxtLink v-if="canUse('services', 'services:view')" to="/my-services" class="store-action">Mis servicios</NuxtLink>
          <NuxtLink v-if="canUse('service_requests', 'service_requests:view')" to="/service-requests" class="store-action">Solicitudes</NuxtLink>
        </div>
      </article>

      <!-- Un comercio que también presta servicios: si su cuenta no lo incluye, se explica cómo pedirlo -->
      <article
        v-if="hasCommerce && !hasProfessionalProfile && modulesReady && !hasModule('services')"
        class="card-premium p-6"
      >
        <div class="mb-4 flex items-center gap-3">
          <div class="rounded-xl bg-blue-50 p-3 text-blue-700">
            <BriefcaseIcon class="h-6 w-6" />
          </div>
          <div>
            <h2 class="text-lg font-bold text-gray-900">¿También prestas servicios?</h2>
            <p class="text-sm text-gray-500">Publica servicios y recibe solicitudes desde tu negocio</p>
          </div>
        </div>
        <p class="mb-5 text-sm text-gray-600">
          Tu cuenta todavía no incluye el módulo de Servicios. Mira por qué y pide a un administrador que lo active.
        </p>
        <NuxtLink to="/modules?module=services" class="store-action">Ver cómo activarlo</NuxtLink>
      </article>
    </section>

    <section class="card-premium p-6">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 class="text-lg font-bold text-gray-900">Dónde se ve tu negocio</h2>
          <p class="mt-1 max-w-2xl text-sm text-gray-600">
            Tu perfil es tu presentación y tu tienda es donde se compra. El catálogo es el mismo en los dos; la tienda decide si se ve.
          </p>
        </div>
        <NuxtLink to="/settings" class="store-action self-start">Abrir configuración</NuxtLink>
      </div>
      <div class="mt-5 grid grid-cols-1 gap-3 border-t border-gray-100 pt-5 sm:grid-cols-2">
        <div class="rounded-xl bg-gray-50 p-4">
          <p class="font-semibold text-gray-800">Perfil público</p>
          <p class="mt-1 text-sm text-gray-500">Identidad, publicaciones, servicios y reputación. Siempre visible.</p>
          <p v-if="hasCommerce" class="mt-2 text-sm" :class="catalogInProfile ? 'text-green-700' : 'text-gray-500'">
            {{ catalogInProfileText }}
          </p>
          <NuxtLink v-if="username" :to="`/p/${username}`" class="mt-3 inline-flex text-sm font-semibold text-workplace-red hover:underline">
            Ver mi perfil
          </NuxtLink>
          <span v-else class="mt-3 inline-block text-xs text-gray-400">Configura tu nombre de usuario en Mi Perfil.</span>
        </div>
        <div class="rounded-xl bg-gray-50 p-4">
          <p class="font-semibold text-gray-800">Tienda pública</p>
          <p class="mt-1 text-sm text-gray-500">Catálogo comercial, precios, entrega y pedidos.</p>
          <p v-if="hasCommerce" class="mt-2 text-sm" :class="published ? 'text-green-700' : 'text-amber-700'">
            {{ storeStatusText }}
          </p>
          <NuxtLink v-if="hasCommerce" to="/settings" class="mt-3 inline-flex text-sm font-semibold text-workplace-red hover:underline">
            Configurar tienda y URL pública
          </NuxtLink>
          <span v-else class="mt-3 inline-block text-xs text-gray-400">
            Tu perfil profesional no necesita una tienda comercial para publicar servicios.
          </span>
        </div>
      </div>
    </section>

    <p v-if="!hasCommerce && !hasProfessionalProfile" class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
      Tu cuenta todavía no tiene un perfil comercial o profesional activo. Puedes revisar las opciones disponibles en
      <NuxtLink to="/pricing" class="font-semibold underline">Planes y Precios</NuxtLink>.
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { BuildingStorefrontIcon, BriefcaseIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import ShareStoreModal from '~/components/modals/ShareStoreModal.vue'
import StoreAppearance from '~/components/store/StoreAppearance.vue'
import { useSettings } from '~/composables/commerce/useSettings'
import { useModules } from '~/composables/commerce/useModules'
import { STATS_PERIODS, conversionText, storeDelta } from '~/utils/storeStats'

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

const { commerce, loadSettings } = useSettings()
const showShare = ref(false)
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

const checklist = computed(() => {
  const c = commerce.value
  return [
    { label: 'Dirección web de la tienda', done: !!c?.slug, to: '/settings' },
    { label: 'Descripción del negocio', done: !!c?.description?.trim(), to: '/settings' },
    { label: 'Dirección y teléfono', done: !!c?.address?.trim() && !!c?.phone?.trim(), to: '/settings' },
    { label: 'Ubicación en el mapa', done: c?.latitude != null && c?.longitude != null, to: '/settings' },
    { label: 'Tienda visible al público', done: c?.isPublic !== false, to: '/settings' },
    { label: 'Primer producto', done: productCount.value > 0, to: '/menu' },
  ]
})
const doneCount = computed(() => checklist.value.filter((i) => i.done).length)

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

<style scoped>
.store-action {
  @apply inline-flex items-center rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 transition-colors hover:border-workplace-red hover:text-workplace-red;
}
</style>
