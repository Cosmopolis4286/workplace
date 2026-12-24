<template>
  <div>
    <PageHeader
      title="Solicitudes de Servicio"
      :description="viewAs === 'provider' ? 'Solicitudes recibidas de tus clientes' : 'Solicitudes que has enviado a proveedores'"
      :icon="ClipboardDocumentListIcon"
      :breadcrumb="[{ label: 'Solicitudes de Servicio' }]"
      :stats="headerStats"
    >
      <template #actions>
        <div class="mr-2 flex items-center gap-1 rounded-xl border border-gray-200 bg-white p-1 shadow-sm">
          <button
            class="rounded-lg px-3 py-2 text-xs font-semibold transition-all"
            :class="viewMode === 'requests' ? 'bg-gray-900 text-white' : 'text-gray-500 hover:bg-gray-50'"
            @click="viewMode = 'requests'"
          >Contrataciones</button>
          <button
            class="rounded-lg px-3 py-2 text-xs font-semibold transition-all"
            :class="viewMode === 'inquiries' ? 'bg-blue-600 text-white' : 'text-gray-500 hover:bg-gray-50'"
            @click="viewMode = 'inquiries'"
          >Consultas</button>
        </div>
        <!-- Toggle recibidas / enviadas — solo para PROFESIONAL (proveedores) -->
        <div v-if="!isNormal" class="flex items-center bg-white border border-gray-200 rounded-xl p-1 gap-1 shadow-sm">
          <button
            class="px-4 py-2 rounded-lg text-sm font-semibold transition-all"
            :class="viewAs === 'provider' ? 'bg-red-600 text-white shadow-sm' : 'text-gray-500 hover:bg-gray-50'"
            @click="switchView('provider')"
          >
            Recibidas
          </button>
          <button
            class="px-4 py-2 rounded-lg text-sm font-semibold transition-all"
            :class="viewAs === 'client' ? 'bg-red-600 text-white shadow-sm' : 'text-gray-500 hover:bg-gray-50'"
            @click="switchView('client')"
          >
            Enviadas
          </button>
        </div>
      </template>
    </PageHeader>

    <!-- Error banner -->
    <div v-if="error" class="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between">
      <p class="text-red-700 text-sm">{{ error }}</p>
      <button class="text-red-500 hover:text-red-700" @click="error = null">
        <XMarkIcon class="h-4 w-4" />
      </button>
    </div>

    <!-- Actualización disponible (vía notificación en vivo) -->
    <Transition enter-active-class="duration-200 ease-out" enter-from-class="opacity-0 -translate-y-2" enter-to-class="opacity-100 translate-y-0">
      <div v-if="hasLiveUpdate" class="mb-4 p-3 bg-blue-50 border border-blue-200 rounded-lg flex items-center justify-between gap-3">
        <p class="text-blue-700 text-sm flex items-center gap-2">
          <span class="relative flex h-2 w-2">
            <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
            <span class="relative inline-flex rounded-full h-2 w-2 bg-blue-500" />
          </span>
          Hay actualizaciones nuevas en tus solicitudes
        </p>
        <button class="text-xs font-semibold text-blue-700 hover:text-blue-900 flex-shrink-0" @click="applyLiveUpdate">
          Actualizar ahora
        </button>
      </div>
    </Transition>

    <ServiceInquiriesPanel v-if="viewMode === 'inquiries'" :as-role="viewAs" />

    <div v-else class="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <ServiceRequestsList
        :filtered="requests"
        :filters="filters"
        :active-filter="activeFilter"
        :count-by-status="countForFilter"
        :loading="loading"
        :loading-more="loadingMore"
        :has-more="hasMore"
        :search="search"
        :service-filter-name="serviceFilterName"
        :total="total"
        :view-as="viewAs"
        :is-normal="isNormal"
        :contact-avatar-url="contactAvatarUrl"
        :default-rate="defaultRate"
        :format-conversion="formatConversion"
        :format-date="formatDate"
        :format-date-time="formatDateTime"
        :format-price="formatPrice"
        :time-ago="timeAgo"
        @update:active-filter="setFilter"
        @update:search="onSearchInput"
        @clear-service="clearServiceFilter"
        @load-more="loadMore"
        @open-detail="openDetail"
        @switch-view="switchView"
      />

      <ServiceRequestsSidebar
        :tasks="tasks"
        :is-normal="isNormal"
        :view-as="viewAs"
        @pick="setFilter"
      />
    </div>

    <!-- Modal de detalle -->
    <ServiceRequestDetailModal
      v-if="selectedReq"
      :show="!!selectedReq"
      :req="selectedReq"
      :is-provider="viewAs === 'provider'"
      @close="onModalClose"
      @updated="onRequestUpdated"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ClipboardDocumentListIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import ServiceRequestsList, { type ServiceRequest } from '~/components/service-requests/ServiceRequestsList.vue'
import ServiceRequestsSidebar from '~/components/service-requests/ServiceRequestsSidebar.vue'
import ServiceRequestDetailModal from '~/components/modals/ServiceRequestDetailModal.vue'
import ServiceInquiriesPanel from '~/components/service-requests/ServiceInquiriesPanel.vue'
import { useApi } from '~/composables/core/useApi'
import { useExchangeRates } from '~/composables/wallets/useExchangeRates'
import { useNotifications, type Notification } from '~/composables/notifications/useNotifications'
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import { useDateFormat } from '~/composables/core/useDateFormat'
import { useServiceRequestMessages } from '~/composables/services/useServiceRequestMessages'
import { useServiceRequestsUnreadBadge } from '~/composables/services/useServiceRequestsUnreadBadge'
import { REQUEST_FILTERS, filterCount, statusParam } from '~/utils/serviceRequestFilters'
import { usePageRefresh } from '~/composables/ui/usePageRefresh'

definePageMeta({ middleware: 'auth' })

const route = useRoute()
const router = useRouter()
const { user } = useAuth()
const { get, patch } = useApi()
const { defaultRate, formatConversion, fetchRates } = useExchangeRates()
const { getAssetUrl } = useAssetUrl()
const { formatPreferredDate, formatDateTime: fmtDateTime, timeAgo: fmtTimeAgo } = useDateFormat()

const isNormal = computed(() => user.value?.role === 'NORMAL')
const viewMode = ref<'requests' | 'inquiries'>(route.query.view === 'inquiries' ? 'inquiries' : 'requests')

function contactAvatarUrl(req: ServiceRequest): string | null {
  return getAssetUrl(viewAs.value === 'provider' ? req.clientAvatar : req.providerAvatar, { width: 160 })
}

const filters = REQUEST_FILTERS

const requests     = ref<ServiceRequest[]>([])
const total        = ref(0)
// Conteos por estado de TODA la vista (vienen del backend, no de la página cargada).
const counts       = ref<Record<string, number>>({})
const page         = ref(1)
const hasMore      = ref(false)
const loadingMore  = ref(false)
const search       = ref('')
const serviceFilter = ref<string | null>(typeof route.query.service === 'string' ? route.query.service : null)
const loading      = ref(false)
const error        = ref<string | null>(null)
const activeFilter = ref('ALL')
const initialViewAs = route.query.as === 'client' || route.query.as === 'provider'
  ? route.query.as
  : user.value?.role === 'NORMAL' ? 'client' : 'provider'
const viewAs       = ref<'provider' | 'client'>(initialViewAs)
const selectedReq  = ref<ServiceRequest | null>(null)

function countByStatus(status: string) {
  return counts.value[status] ?? 0
}
const countForFilter = (value: string) => filterCount(counts.value, value)
const serviceFilterName = computed(() => {
  if (!serviceFilter.value) return ''
  return requests.value.find((r) => r.serviceId === serviceFilter.value)?.serviceName ?? 'este servicio'
})

const headerStats = computed(() => [
  { label: 'Total', value: String(filterCount(counts.value, 'ALL')) },
  { label: 'Pendientes', value: String(countByStatus('PENDING')) },
  { label: 'En curso', value: String(countForFilter('ACTIVE') + countByStatus('CONTACTED')) },
  { label: 'Cerradas', value: String(countByStatus('CLOSED')) },
])

// Qué requiere atención ahora, según el rol; cada línea filtra la lista.
const tasks = computed(() => {
  const n = (v: string) => countForFilter(v)
  const list: { filter: string; label: string; count: number; tone: 'warn' | 'info' }[] =
    viewAs.value === 'provider'
      ? [
          { filter: 'PENDING', label: 'por responder', count: n('PENDING') + n('SEEN'), tone: 'warn' },
          { filter: 'CONTACTED', label: 'aceptadas: acuerda y empieza', count: n('CONTACTED'), tone: 'info' },
          { filter: 'ACTIVE', label: 'en curso', count: n('ACTIVE'), tone: 'info' },
          { filter: 'REVIEW', label: 'esperando confirmación del cliente', count: n('REVIEW'), tone: 'info' },
        ]
      : [
          { filter: 'REVIEW', label: 'por confirmar que las recibiste', count: n('REVIEW'), tone: 'warn' },
          { filter: 'ACTIVE', label: 'en curso', count: n('ACTIVE'), tone: 'info' },
          { filter: 'CONTACTED', label: 'aceptadas, acuerda los detalles', count: n('CONTACTED'), tone: 'info' },
          { filter: 'PENDING', label: 'esperando respuesta', count: n('PENDING') + n('SEEN'), tone: 'info' },
        ]
  return list.filter((t) => t.count > 0)
})

// Abrir la solicitud no basta para "verla": el cliente recibe un aviso de que
// ya la viste, así que se marca solo si el detalle sigue abierto unos segundos.
let seenTimer: ReturnType<typeof setTimeout> | undefined
function openDetail(req: ServiceRequest) {
  selectedReq.value = req
  clearTimeout(seenTimer)
  if (viewAs.value === 'provider' && req.status === 'PENDING') {
    seenTimer = setTimeout(() => markSeen(req.id), 3000)
  }
}

async function markSeen(id: string) {
  if (selectedReq.value?.id !== id) return
  try {
    await patch(`/services/requests/${id}/status`, { status: 'SEEN' })
    const idx = requests.value.findIndex(r => r.id === id)
    if (idx !== -1 && requests.value[idx].status === 'PENDING') {
      bumpCounts('PENDING', 'SEEN')
      requests.value[idx].status = 'SEEN'
      selectedReq.value = { ...requests.value[idx] }
    }
  } catch (e) {
    console.warn('[solicitudes] auto-mark SEEN failed:', e)
  }
}

function bumpCounts(from: string, to: string) {
  if (from === to) return
  counts.value = {
    ...counts.value,
    [from]: Math.max(0, (counts.value[from] ?? 0) - 1),
    [to]: (counts.value[to] ?? 0) + 1,
  }
}

function onRequestUpdated(updated: ServiceRequest) {
  const idx = requests.value.findIndex(r => r.id === updated.id)
  if (idx !== -1) {
    bumpCounts(requests.value[idx].status, updated.status)
    requests.value[idx] = updated
  }
  selectedReq.value = updated
}

const { fetchUnreadCountByRequest } = useServiceRequestMessages()
const { refresh: refreshUnreadBadge } = useServiceRequestsUnreadBadge()

// Fetch separado del listado principal (no toca services.service.ts / backend
// de ServiceRequest) para mantener ese dominio desacoplado de mensajería —
// mismo criterio ya usado para avatares en el backend (withAvatars en batch).
async function refreshUnreadByRequest() {
  try {
    const counts = await fetchUnreadCountByRequest()
    for (const r of requests.value) {
      r.unreadCount = counts[r.id] ?? 0
    }
  } catch {
    // non-blocking
  }
}

// Descarta respuestas viejas al cambiar rápido entre Recibidas/Enviadas.
let fetchRequestId = 0

const PAGE_SIZE = 20

function buildQuery(pageNumber: number) {
  const q = new URLSearchParams({ as: viewAs.value, page: String(pageNumber), limit: String(PAGE_SIZE) })
  const st = statusParam(activeFilter.value)
  if (st) q.set('status', st)
  if (search.value.trim()) q.set('search', search.value.trim())
  if (serviceFilter.value) q.set('serviceId', serviceFilter.value)
  return q.toString()
}

usePageRefresh(() => fetchRequests())

async function fetchRequests() {
  const requestId = ++fetchRequestId
  loading.value = true
  error.value = null
  requests.value = []
  page.value = 1
  try {
    const res = await get<{ data: ServiceRequest[]; total: number; counts: Record<string, number> }>(
      `/services/requests/mine?${buildQuery(1)}`,
    )
    if (requestId !== fetchRequestId) return
    requests.value = res.data
    total.value = res.total
    counts.value = res.counts ?? {}
    hasMore.value = res.data.length < res.total
  } catch (e: any) {
    if (requestId !== fetchRequestId) return
    error.value = e?.message ?? 'Error al cargar solicitudes'
  } finally {
    if (requestId === fetchRequestId) loading.value = false
  }
  if (requestId === fetchRequestId) refreshUnreadByRequest()
}

async function loadMore() {
  if (loadingMore.value || !hasMore.value) return
  const requestId = fetchRequestId
  loadingMore.value = true
  try {
    const res = await get<{ data: ServiceRequest[]; total: number }>(`/services/requests/mine?${buildQuery(page.value + 1)}`)
    if (requestId !== fetchRequestId) return
    page.value += 1
    const known = new Set(requests.value.map(r => r.id))
    requests.value = [...requests.value, ...res.data.filter(r => !known.has(r.id))]
    total.value = res.total
    hasMore.value = requests.value.length < res.total
  } catch (e: any) {
    error.value = e?.message ?? 'No se pudieron cargar más solicitudes'
  } finally {
    loadingMore.value = false
  }
  refreshUnreadByRequest()
}

function setFilter(value: string) {
  if (activeFilter.value === value) return
  activeFilter.value = value
  fetchRequests()
}

let searchTimer: ReturnType<typeof setTimeout> | undefined
function onSearchInput(value: string) {
  search.value = value
  clearTimeout(searchTimer)
  searchTimer = setTimeout(fetchRequests, 350)
}

function clearServiceFilter() {
  serviceFilter.value = null
  router.replace({ query: { ...route.query, service: undefined } })
  fetchRequests()
}

// El modal ya llama markRead() internamente al abrir el chat — reflejamos eso
// localmente (decremento, sin refetch) en vez de esperar al próximo fetch, y
// sincronizamos el badge global del sidebar.
function onModalClose() {
  if (selectedReq.value?.unreadCount) {
    const idx = requests.value.findIndex(r => r.id === selectedReq.value!.id)
    if (idx !== -1) requests.value[idx].unreadCount = 0
  }
  clearTimeout(seenTimer)
  selectedReq.value = null
  refreshUnreadBadge()
}

// Abre el modal de una solicitud específica enlazada por id (ej. desde el
// widget del dashboard) — busca primero en la lista ya cargada (evita un
// fetch redundante), y si no está ahí (otra vista o filtro la oculta) la
// trae directo por id. Limpia el query param para que un refresh no la reabra.
async function openFromQuery() {
  const id = route.query.open
  if (typeof id !== 'string') return

  router.replace({ query: { ...route.query, open: undefined } })

  const existing = requests.value.find(r => r.id === id)
  if (existing && matchesCurrentView(existing)) {
    await openDetail(existing)
    return
  }

  try {
    const req = await get<ServiceRequest>(`/services/requests/${id}`)
    // El rol del usuario en ESTA solicitud puede no coincidir con la vista activa
    // (ej. un FREELANCER también pidió un servicio como cliente) — la sincronizamos
    // para que el modal muestre los datos correctos (contacto, próximas acciones, etc).
    const role: 'provider' | 'client' = req.providerId === user.value?.id ? 'provider' : 'client'
    if (role !== viewAs.value) {
      viewAs.value = role
      await fetchRequests()
    }
    await openDetail(req)
  } catch (e) {
    console.warn('[solicitudes] openFromQuery failed:', e)
    error.value = 'No se pudo abrir la solicitud enlazada.'
  }
}

function matchesCurrentView(req: ServiceRequest): boolean {
  return viewAs.value === 'provider'
    ? req.providerId === user.value?.id
    : req.requesterId === user.value?.id
}

function switchView(v: 'provider' | 'client') {
  if (viewAs.value === v) return
  viewAs.value = v
  activeFilter.value = 'ALL'
  search.value = ''
  serviceFilter.value = null
  selectedReq.value = null
  clearTimeout(seenTimer)
  fetchRequests()
}

function formatDate(date: string) {
  return formatPreferredDate(date)
}

function formatDateTime(date: string) {
  return fmtDateTime(date)
}

function formatPrice(price: number) {
  return new Intl.NumberFormat('es-VE', { minimumFractionDigits: 0 }).format(price)
}

function timeAgo(date: string) {
  return fmtTimeAgo(date)
}

// ─── Refresco en vivo vía notificaciones WebSocket ──────────────────────────
const { notifications } = useNotifications()
const hasLiveUpdate = ref(false)
let lastSeenNotificationCount = 0

watch(() => route.query.view, (value) => {
  viewMode.value = value === 'inquiries' ? 'inquiries' : 'requests'
})
watch(() => route.query.as, (value) => {
  if (value === 'provider' || value === 'client') viewAs.value = value
})

watch(notifications, (list: Notification[]) => {
  if (list.length <= lastSeenNotificationCount) return
  const isRelevant = list
    .slice(0, list.length - lastSeenNotificationCount)
    .some((n) => n.link === '/service-requests' || n.link?.startsWith('/service-requests?'))
  lastSeenNotificationCount = list.length
  if (isRelevant) hasLiveUpdate.value = true
})

async function applyLiveUpdate() {
  hasLiveUpdate.value = false
  await fetchRequests()
}

onBeforeUnmount(() => {
  clearTimeout(seenTimer)
  clearTimeout(searchTimer)
})

onMounted(async () => {
  await fetchRequests()
  fetchRates(false, true)
  lastSeenNotificationCount = notifications.value.length
  await openFromQuery()
})
</script>
