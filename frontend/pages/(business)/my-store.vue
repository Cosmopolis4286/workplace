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
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-lg font-bold text-gray-900">Visitas a tu tienda</h2>
        <span class="text-xs text-gray-500">Últimos {{ stats?.days ?? 30 }} días</span>
      </div>
      <p v-if="statsFailed" class="mt-3 text-sm text-gray-500">No pudimos cargar las visitas ahora.</p>
      <template v-else-if="stats">
        <dl class="mt-4 grid grid-cols-3 gap-3">
          <div class="rounded-xl bg-gray-50 p-3">
            <dt class="text-xs text-gray-500">Visitas a la tienda</dt>
            <dd class="text-2xl font-black text-gray-900">{{ stats.totals.storeViews }}</dd>
          </div>
          <div class="rounded-xl bg-gray-50 p-3">
            <dt class="text-xs text-gray-500">Vistas de productos</dt>
            <dd class="text-2xl font-black text-gray-900">{{ stats.totals.productViews }}</dd>
          </div>
          <div class="rounded-xl bg-gray-50 p-3">
            <dt class="text-xs text-gray-500">Pedidos</dt>
            <dd class="text-2xl font-black text-gray-900">{{ stats.totals.orders }}</dd>
          </div>
        </dl>
        <div
          class="mt-4 flex h-20 items-end gap-0.5"
          role="img"
          :aria-label="`Visitas por día: ${stats.totals.storeViews} en ${stats.days} días`"
        >
          <div
            v-for="d in stats.series"
            :key="d.day"
            class="min-h-[2px] flex-1 rounded-t bg-workplace-red/70"
            :style="{ height: `${Math.max(2, (d.storeViews / maxDaily) * 100)}%` }"
            :title="`${d.day}: ${d.storeViews} visitas`"
          />
        </div>
        <p v-if="stats.totals.storeViews === 0" class="mt-3 text-sm text-gray-500">
          Aún no hay visitas. Comparte el enlace de tu tienda para empezar.
        </p>
        <p v-else class="mt-3 text-xs text-gray-500">
          Tus propias visitas no se cuentan. Solo guardamos cuántas visitas hubo por día, nunca quién las hizo.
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

      <article v-if="hasProfessionalProfile" class="card-premium p-6">
        <div class="mb-4 flex items-center gap-3">
          <div class="rounded-xl bg-blue-50 p-3 text-blue-700">
            <BriefcaseIcon class="h-6 w-6" />
          </div>
          <div>
            <h2 class="text-lg font-bold text-gray-900">Perfil profesional</h2>
            <p class="text-sm text-gray-500">Servicios, solicitudes y reputación</p>
          </div>
        </div>
        <p class="mb-5 text-sm text-gray-600">
          Administra tus servicios y atiende las solicitudes de tus clientes sin mezclar esta información con el catálogo comercial.
        </p>
        <div class="flex flex-wrap gap-2">
          <NuxtLink v-if="canUse('my-services', 'services:view')" to="/my-services" class="store-action">Mis servicios</NuxtLink>
          <NuxtLink v-if="canUse('service-requests', 'service_requests:view')" to="/service-requests" class="store-action">Solicitudes</NuxtLink>
        </div>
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

// Visitas y pedidos del comercio (últimos 30 días).
interface StoreStats {
  days: number
  series: { day: string; storeViews: number; productViews: number }[]
  totals: { storeViews: number; productViews: number; orders: number }
}
const stats = ref<StoreStats | null>(null)
const statsFailed = ref(false)
const maxDaily = computed(() => Math.max(1, ...(stats.value?.series.map((d) => d.storeViews) ?? [1])))
async function loadStats() {
  if (!commerce.value?.slug) return
  try {
    const { get } = useApi()
    const res = await get<{ data: StoreStats }>('/catalog/my-store/stats?days=30')
    stats.value = res.data
  } catch {
    statsFailed.value = true
  }
}

onMounted(async () => {
  await Promise.all([loadModules(), hasCommerce.value ? loadSettings() : Promise.resolve()])
  await Promise.all([loadProductCount(), loadProfileSettings(), loadStats()])
})
</script>

<style scoped>
.store-action {
  @apply inline-flex items-center rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 transition-colors hover:border-workplace-red hover:text-workplace-red;
}
</style>
