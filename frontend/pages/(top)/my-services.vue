<template>
  <div>
    <PageHeader
      title="Mis Servicios"
      description="Gestiona los servicios que ofreces"
      :icon="BriefcaseIcon"
      :breadcrumb="[{ label: 'Servicios' }]"
      :stats="headerStats"
    >
      <template #actions>
        <HeaderActionButton variant="primary" :icon="PlusIcon" @click="openCreate">
          Nuevo Servicio
        </HeaderActionButton>
      </template>
    </PageHeader>

    <!-- Sin cuenta de cobro: el backend no deja publicar servicios -->
    <div v-if="hasCollectionAccount === false" class="mb-4 p-4 bg-amber-50 border border-amber-200 rounded-lg flex flex-wrap items-center justify-between gap-3">
      <p class="text-sm text-amber-800">
        <strong>Agrega una cuenta de cobro para publicar servicios.</strong>
        Es donde tus clientes te pagan (pago móvil, transferencia o Zelle).
      </p>
      <NuxtLink to="/settings?seccion=ventas" class="btn-primary text-sm">Agregar cuenta</NuxtLink>
    </div>

    <!-- Error banner -->
    <div v-if="error" class="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between">
      <p class="text-sm text-red-700">{{ error }}</p>
      <button @click="error = null"><XMarkIcon class="h-5 w-5 text-red-400" /></button>
    </div>

    <!-- Stats cards -->
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      <div class="card p-4">
        <p class="text-xs text-gray-500 mb-1">Total</p>
        <p class="text-2xl font-bold text-gray-900">{{ stats.total }}</p>
      </div>
      <div class="card p-4">
        <p class="text-xs text-gray-500 mb-1">Activos</p>
        <p class="text-2xl font-bold text-green-600">{{ stats.activos }}</p>
      </div>
      <div class="card p-4">
        <p class="text-xs text-gray-500 mb-1">Pausados</p>
        <p class="text-2xl font-bold text-yellow-600">{{ stats.pausados }}</p>
      </div>
      <NuxtLink to="/service-requests" class="card p-4 hover:shadow-md transition-shadow">
        <p class="text-xs text-gray-500 mb-1">Solicitudes en curso</p>
        <p class="text-2xl font-bold text-blue-600">{{ openRequests ?? '—' }}</p>
        <p class="mt-0.5 text-[11px] text-gray-400">{{ stats.inactivos }} servicio{{ stats.inactivos === 1 ? '' : 's' }} inactivo{{ stats.inactivos === 1 ? '' : 's' }}</p>
      </NuxtLink>
    </div>

    <!-- Filters -->
    <div class="card p-4 mb-6 flex flex-col sm:flex-row gap-3">
      <div class="relative flex-1">
        <MagnifyingGlassIcon class="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <input
          v-model="search"
          @input="onSearch"
          type="text"
          placeholder="Buscar servicios..."
          class="w-full pl-9 pr-4 py-2 min-h-[44px] sm:min-h-0 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-400"
        />
      </div>
      <select
        v-model="filterStatus"
        @change="applyFilter"
        class="border border-gray-200 rounded-lg px-3 py-2 min-h-[44px] sm:min-h-0 text-sm focus:outline-none focus:ring-2 focus:ring-red-500/20 bg-white"
      >
        <option value="">Todos los estados</option>
        <option value="ACTIVE">Activos</option>
        <option value="PAUSED">Pausados</option>
        <option value="INACTIVE">Inactivos</option>
      </select>
    </div>

    <!-- Loading skeleton -->
    <div v-if="loading" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      <div v-for="n in 6" :key="n" class="card p-5 animate-pulse space-y-3">
        <div class="h-5 bg-gray-200 rounded w-3/4"></div>
        <div class="h-3 bg-gray-100 rounded w-full"></div>
        <div class="h-3 bg-gray-100 rounded w-2/3"></div>
        <div class="flex justify-between mt-2">
          <div class="h-6 bg-gray-200 rounded w-20"></div>
          <div class="h-6 bg-gray-100 rounded w-16"></div>
        </div>
      </div>
    </div>

    <!-- Empty state -->
    <div v-else-if="filteredServices.length === 0" class="card p-12 text-center">
      <BriefcaseIcon class="h-12 w-12 text-gray-300 mx-auto mb-4" />
      <h3 class="text-lg font-medium text-gray-900 mb-1">No hay servicios</h3>
      <p class="text-sm text-gray-500 mb-4">
        {{ search
          ? 'No se encontraron resultados para tu búsqueda.'
          : filterStatus
            ? `No tienes servicios con estado "${SERVICE_STATUS_LABELS[filterStatus as Service['status']]}".`
            : 'Crea tu primer servicio para comenzar.' }}
      </p>
      <ul v-if="!search && !filterStatus" class="mx-auto mb-5 max-w-sm space-y-1.5 text-left text-xs text-gray-500">
        <li>1. Describe qué haces, tu precio y cómo lo ofreces (presencial o remoto).</li>
        <li>2. Agrega una cuenta de cobro para que tus clientes te paguen.</li>
        <li>3. Publícalo y comparte el enlace: las solicitudes llegan a «Solicitudes de servicio».</li>
      </ul>
      <button v-if="!search && !filterStatus" @click="openCreate" class="btn-primary">
        <PlusIcon class="h-4 w-4 mr-2" />
        Crear mi primer servicio
      </button>
    </div>

    <!-- Services grid -->
    <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      <ServiceCard
        v-for="service in filteredServices"
        :key="service.id"
        :service="service"
        @toggle-status="confirmToggleStatus"
        @view-metrics="openMetrics"
        @edit="openEdit"
        @delete="confirmDelete"
        @archive="confirmArchive"
        @duplicate="duplicateService"
        @copy-link="copyServiceLink"
      />
    </div>

    <div v-if="!loading && hasMore" class="mt-6 flex flex-col items-center gap-2">
      <p class="text-xs text-gray-400">Mostrando {{ services.length }} de {{ totalCount }}</p>
      <button class="btn-secondary" :disabled="loadingMore" @click="loadMore">
        {{ loadingMore ? 'Cargando...' : 'Cargar más' }}
      </button>
    </div>

    <ServiceFormModal
      ref="formModalRef"
      :show="showModal"
      :editing="editing"
      :catalog-categories="catalogCategories"
      :modalities="modalities"
      :saving="saving"
      @close="showModal = false"
      @submit="handleSubmit"
    />

    <ServiceMetricsModal
      :target="metricsTarget"
      :data="metricsData"
      :loading="metricsLoading"
      :error="metricsError"
      @close="closeMetrics"
      @refresh="metricsTarget && openMetrics(metricsTarget)"
    />

  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  BriefcaseIcon,
  PlusIcon,
  XMarkIcon,
  MagnifyingGlassIcon,
} from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import HeaderActionButton from '~/components/ui/HeaderActionButton.vue'
import ServiceCard from '~/components/services/ServiceCard.vue'
import ServiceFormModal from '~/components/services/ServiceFormModal.vue'
import ServiceMetricsModal, { type ServiceMetricsData } from '~/components/services/ServiceMetricsModal.vue'
import { useMyServices, SERVICE_STATUS_LABELS, type Service } from '~/composables/services/useMyServices'
import { useConfirm } from '~/composables/ui/useConfirm'
import { useToast } from '~/composables/ui/useToast'
import { useDirectPayments } from '~/composables/payments/useDirectPayments'

definePageMeta({ middleware: 'auth' })

const {
  services,
  totalCount,
  currentPage,
  catalogCategories,
  modalities,
  loading,
  error,
  stats,
  fetchStats,
  fetchServices,
  fetchCatalogCategories,
  fetchModalities,
  createService,
  updateService,
  toggleStatus: toggleServiceStatus,
  deleteService,
} = useMyServices()

const { confirm } = useConfirm()
const toast = useToast()
const { listMyAccounts } = useDirectPayments()
// null = todavía no se sabe (no mostrar el aviso mientras carga).
const hasCollectionAccount = ref<boolean | null>(null)
async function checkCollectionAccount() {
  try {
    hasCollectionAccount.value = (await listMyAccounts()).some(a => a.isActive)
  } catch {
    hasCollectionAccount.value = null
  }
}

// Solicitudes abiertas que le llegaron como proveedor (null = aún no se sabe).
const openRequests = ref<number | null>(null)
async function loadOpenRequests() {
  try {
    const { get } = useApi()
    const res = await get<{ active: number }>('/services/requests/stats')
    openRequests.value = res.active
  } catch {
    openRequests.value = null
  }
}

const search = ref('')
const filterStatus = ref('')
const showModal = ref(false)
const editing = ref<Service | null>(null)
const formModalRef = ref<InstanceType<typeof ServiceFormModal> | null>(null)
const metricsTarget = ref<Service | null>(null)
const metricsData = ref<ServiceMetricsData | null>(null)
const metricsLoading = ref(false)
const metricsError = ref<string | null>(null)
const saving = ref(false)
const loadingMore = ref(false)

const hasMore = computed(() => services.value.length < totalCount.value)

async function loadMore() {
  loadingMore.value = true
  try {
    await fetchServices({ search: search.value, status: filterStatus.value, page: currentPage.value + 1, append: true })
  } finally {
    loadingMore.value = false
  }
}

const headerStats = computed(() => [
  { label: 'Servicios activos', value: String(stats.value.activos) },
  { label: 'Total servicios', value: String(stats.value.total) },
])

const filteredServices = computed(() => services.value)

let searchTimer: ReturnType<typeof setTimeout>
function onSearch() {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => fetchServices({ search: search.value, status: filterStatus.value }), 350)
}

function applyFilter() {
  fetchServices({ search: search.value, status: filterStatus.value })
}

function openCreate() {
  editing.value = null
  showModal.value = true
}

function openEdit(service: Service) {
  editing.value = service
  showModal.value = true
}

async function handleSubmit(payload: Record<string, unknown>) {
  saving.value = true
  try {
    if (editing.value) {
      await updateService(editing.value.id, payload)
      showModal.value = false
    } else {
      // El modal queda abierto en modo edición para subir imágenes ahí mismo
      // (necesitan el id del servicio ya creado).
      editing.value = await createService(payload)
      await nextTick()
      formModalRef.value?.markSaved('Servicio creado. Ahora puedes agregar imágenes o cerrar.')
    }
  } catch (e: any) {
    formModalRef.value?.setError(e?.message ?? 'Error al guardar el servicio')
  } finally {
    saving.value = false
  }
}

async function confirmDelete(service: Service) {
  // Borrar elimina también sus solicitudes, reseñas y mensajes: con historial
  // solo se archiva (el backend lo exige igual).
  if (service.requestCount) {
    await confirmArchive(service, true)
    return
  }
  await confirm({
    title: 'Eliminar servicio',
    message: `¿Estás seguro de eliminar ${service.name}? Esta acción no se puede deshacer.`,
    confirmText: 'Eliminar',
    variant: 'danger',
    onConfirm: async () => {
      try {
        await deleteService(service.id)
      } catch (e: any) {
        return e?.message ?? 'Error al eliminar'
      }
    },
  })
}

async function confirmArchive(service: Service, fromDelete = false) {
  if (service.openRequestCount) {
    await confirm({
      title: 'Tiene solicitudes en curso',
      message: `${service.name} tiene ${service.openRequestCount} solicitud${service.openRequestCount === 1 ? '' : 'es'} en curso. Termínalas o cancélalas antes de archivarlo; mientras tanto puedes pausarlo para no recibir más.`,
      confirmText: 'Entendido',
      cancelText: 'Cerrar',
    })
    return
  }
  await confirm({
    title: 'Archivar servicio',
    message: `${service.name} tiene ${service.requestCount} solicitud${service.requestCount === 1 ? '' : 'es'} en su historial${fromDelete ? ', así que no se puede eliminar' : ''}. Se archivará (Inactivo): dejará de verse en el catálogo pero conservas el historial y las reseñas. Puedes reactivarlo cuando quieras.`,
    confirmText: 'Archivar',
    onConfirm: async () => {
      try {
        await updateService(service.id, { status: 'INACTIVE' })
        fetchStats()
      } catch (e: any) {
        return e?.message ?? 'Error al archivar'
      }
    },
  })
}

async function duplicateService(service: Service) {
  // La copia queda pausada: no gasta cupo del plan hasta que la actives (sin imágenes).
  try {
    const copy = await createService({
      name: `${service.name} (copia)`.slice(0, 120),
      description: service.description,
      price: Number(service.price),
      priceUnit: service.priceUnit,
      duration: service.duration,
      tags: service.tags,
      modalities: service.modalities,
      itemFields: service.itemFields,
      categoryId: service.categoryId ?? service.category?.id,
      status: 'PAUSED',
    } as Partial<Service>)
    toast.success('Servicio duplicado', 'Está pausado: ajústalo y actívalo cuando esté listo.')
    openEdit(copy)
  } catch (e: any) {
    toast.error('No se pudo duplicar', e?.message)
  }
}

async function copyServiceLink(service: Service) {
  try {
    await navigator.clipboard.writeText(`${window.location.origin}/servicio/${service.id}`)
    toast.success('Enlace copiado')
  } catch {
    toast.error('No se pudo copiar el enlace')
  }
}

async function confirmToggleStatus(service: Service) {
  const willPause = service.status === 'ACTIVE'
  const openNote = willPause && service.openRequestCount
    ? ` Las ${service.openRequestCount} solicitud${service.openRequestCount === 1 ? '' : 'es'} en curso no se cancelan.`
    : ''
  await confirm({
    title: willPause ? 'Pausar servicio' : 'Activar servicio',
    message: `¿Estás seguro de que deseas ${willPause ? 'pausar' : 'activar'} el servicio ${service.name}? ${
      willPause ? 'El servicio dejará de ser visible para los clientes.' : 'El servicio volverá a ser visible para los clientes.'
    }${openNote}`,
    confirmText: willPause ? 'Pausar' : 'Activar',
    onConfirm: async () => {
      try {
        await toggleServiceStatus(service.id)
      } catch (e: any) {
        return e?.message ?? 'Error al cambiar estado'
      }
    },
  })
}

// Descarta respuestas de métricas que llegan tarde para un servicio que ya no
// es el que está abierto (ej. el usuario cierra y abre otro modal rápido).
let metricsRequestId = 0

async function openMetrics(service: Service) {
  const requestId = ++metricsRequestId
  const isRefresh = metricsTarget.value?.id === service.id && metricsData.value !== null
  metricsTarget.value = service
  metricsError.value = null
  // En un refresh mantenemos los datos previos visibles en vez de taparlos con
  // el skeleton — el ícono de recarga ya indica que hay una petición en curso.
  if (!isRefresh) metricsData.value = null
  metricsLoading.value = true
  const { get } = useApi()
  try {
    const data = await get<ServiceMetricsData>(`/services/${service.id}/metrics`)
    if (requestId !== metricsRequestId) return
    metricsData.value = data
  } catch (e: any) {
    if (requestId !== metricsRequestId) return
    metricsError.value = e?.message ?? 'No se pudieron cargar las métricas'
  } finally {
    if (requestId === metricsRequestId) metricsLoading.value = false
  }
}

function closeMetrics() {
  metricsRequestId++
  metricsTarget.value = null
  metricsData.value = null
  metricsError.value = null
}

onBeforeUnmount(() => clearTimeout(searchTimer))

const route = useRoute()
const router = useRouter()

onMounted(async () => {
  await Promise.all([fetchServices(), fetchCatalogCategories(true), fetchStats(), fetchModalities(), checkCollectionAccount(), loadOpenRequests()])

  const editId = typeof route.query.edit === 'string' ? route.query.edit : null
  const metricsId = typeof route.query.metrics === 'string' ? route.query.metrics : null
  if (editId) {
    const target = services.value.find(s => s.id === editId)
    if (target) openEdit(target)
    router.replace({ query: { ...route.query, edit: undefined } })
  } else if (metricsId) {
    const target = services.value.find(s => s.id === metricsId)
    if (target) openMetrics(target)
    router.replace({ query: { ...route.query, metrics: undefined } })
  }
})
</script>
