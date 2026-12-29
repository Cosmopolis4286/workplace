<template>
  <div class="p-6 max-w-5xl mx-auto space-y-6">

    <PageHeader
      title="Reportes de Usuarios"
      description="Revisa y resuelve los problemas reportados por clientes y proveedores."
      :icon="FlagIcon"
      :breadcrumb="[{ label: 'Reportes' }]"
      :stats="headerStats"
    />

    <div class="flex flex-wrap gap-2">
      <button
        v-for="opt in STATUS_FILTERS"
        :key="opt.value ?? 'all'"
        type="button"
        class="px-3 py-1.5 rounded-full text-xs font-semibold transition-colors"
        :class="statusFilter === opt.value ? 'bg-workplace-red text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'"
        @click="setFilter(opt.value)"
      >
        {{ opt.label }}
      </button>
    </div>

    <div v-if="loading" class="space-y-3">
      <div v-for="i in 3" :key="i" class="h-24 bg-gray-100 rounded-2xl animate-pulse" />
    </div>

    <div v-else-if="items.length === 0" class="bg-white rounded-2xl border border-gray-200 p-12 text-center">
      <CheckCircleIcon class="h-10 w-10 text-green-400 mx-auto mb-3" />
      <p class="text-sm text-gray-500">No hay reportes {{ statusFilter ? STATUS_LABELS[statusFilter].toLowerCase() : '' }}.</p>
    </div>

    <div v-else class="space-y-4">
      <div
        v-for="item in items"
        :key="item.id"
        class="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden"
      >
        <div class="px-6 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-gray-100">
          <div>
            <p class="text-sm font-bold text-gray-900">{{ item.reporter?.firstName }} {{ item.reporter?.lastName }}</p>
            <p class="text-xs text-gray-400">{{ item.reporter?.email }} · {{ ENTITY_LABELS[item.entityType] }}</p>
          </div>
          <span class="badge" :class="STATUS_CLASSES[item.status]">{{ STATUS_LABELS[item.status] }}</span>
        </div>

        <div class="px-6 py-4 space-y-2">
          <p class="text-sm font-semibold text-gray-900">{{ item.reason }}</p>
          <p v-if="item.description" class="text-sm text-gray-600 bg-gray-50 rounded-xl p-3">{{ item.description }}</p>
          <p v-if="item.entityId" class="text-xs text-gray-400 font-mono">ID: {{ item.entityId }}</p>
          <p v-if="item.adminNotes" class="text-xs text-gray-500 italic">Notas previas: {{ item.adminNotes }}</p>
          <button
            type="button"
            class="text-xs font-semibold text-blue-600 hover:underline"
            @click="openChatId = openChatId === item.id ? null : item.id"
          >{{ openChatId === item.id ? 'Ocultar conversación' : 'Conversar con quien reportó' }}</button>
          <ConversationChat
            v-if="openChatId === item.id && currentUserId"
            thread-type="REPORT"
            :thread-id="item.id"
            :current-user-id="currentUserId"
            :title="`Conversación con ${item.reporter?.firstName ?? 'el usuario'}`"
          />
        </div>

        <div v-if="item.status === 'PENDING' || item.status === 'IN_REVIEW'" class="px-6 pb-4">
          <textarea
            v-model="notesDraft[item.id]"
            rows="2"
            placeholder="Notas internas (opcional)"
            class="w-full px-3 py-2 text-sm border-2 border-gray-200 rounded-xl focus:outline-none focus:border-red-400 resize-none"
          />
        </div>

        <!-- Ocultar/reactivar el servicio reportado: independiente del estado del
             reporte en sí, para poder revertir una ocultación incluso si el
             reporte ya se marcó resuelto/descartado. -->
        <div v-if="item.entityType === 'SERVICE' && item.entityId" class="px-6 pb-4 flex justify-end">
          <button
            v-if="serviceStatusById[item.id] !== 'INACTIVE'"
            class="px-4 py-2 border border-red-200 text-red-600 rounded-xl text-sm font-medium hover:bg-red-50 disabled:opacity-60"
            :disabled="hidingServiceId === item.id"
            @click="hideReportedService(item)"
          >
            {{ hidingServiceId === item.id ? 'Ocultando…' : 'Ocultar servicio' }}
          </button>
          <button
            v-else
            class="px-4 py-2 border border-green-200 text-green-700 rounded-xl text-sm font-medium hover:bg-green-50 disabled:opacity-60"
            :disabled="hidingServiceId === item.id"
            @click="unhideReportedService(item)"
          >
            {{ hidingServiceId === item.id ? 'Reactivando…' : 'Reactivar servicio' }}
          </button>
        </div>

        <p v-if="(item.entityType === 'POST' || item.entityType === 'POST_COMMENT') && (item.status === 'PENDING' || item.status === 'IN_REVIEW')" class="px-6 pb-3 text-xs text-gray-500">
          Al marcarlo como «Resuelto» se elimina el contenido denunciado; «Descartado» lo deja como está.
        </p>

        <div v-if="item.status === 'PENDING' || item.status === 'IN_REVIEW'" class="px-6 py-4 bg-gray-50 flex flex-wrap items-center justify-end gap-3">
          <button
            v-if="item.status === 'PENDING'"
            class="px-4 py-2 border border-gray-200 text-gray-600 rounded-xl text-sm font-medium hover:bg-white"
            :disabled="processingId === item.id"
            @click="setStatus(item.id, 'IN_REVIEW')"
          >
            Marcar en revisión
          </button>
          <button
            class="px-4 py-2 border border-gray-200 text-gray-600 rounded-xl text-sm font-medium hover:bg-white"
            :disabled="processingId === item.id"
            @click="setStatus(item.id, 'DISMISSED')"
          >
            Descartar
          </button>
          <button
            class="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-xl text-sm font-medium disabled:opacity-60"
            :disabled="processingId === item.id"
            @click="setStatus(item.id, 'RESOLVED')"
          >
            {{ processingId === item.id ? 'Procesando…' : 'Marcar resuelto' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: ['auth'] })

import { ref, reactive, computed, onMounted } from 'vue'
import { CheckCircleIcon, FlagIcon } from '@heroicons/vue/24/outline'
import { useReports, type Report, type ReportStatus, type ReportEntityType } from '~/composables/dashboard/useReports'
import { useApi } from '~/composables/core/useApi'
import { useConfirm } from '~/composables/ui/useConfirm'
import PageHeader from '~/components/ui/PageHeader.vue'
import ConversationChat from '~/components/conversations/ConversationChat.vue'
import { useAuth } from '~/composables/auth/useAuth'

const { user: chatUser } = useAuth()
const currentUserId = computed(() => chatUser.value?.id ?? '')
const openChatId = ref<string | null>(null)

// El guard vive en middleware/auth.ts vía permiso reviews:moderate (ver
// PermissionsGuard en el backend) — esta página no necesita chequeo propio.
const { confirm } = useConfirm()
const { fetchAllReports, moderateReport } = useReports()
const { patch: apiPatch } = useApi()

const items = ref<Report[]>([])
const loading = ref(true)
const processingId = ref<string | null>(null)
const hidingServiceId = ref<string | null>(null)
const statusFilter = ref<ReportStatus | undefined>('PENDING')
const notesDraft = reactive<Record<string, string>>({})
// Estado del Service moderado, por reporte (keyed por report.id, no por
// entityId, porque un mismo servicio puede tener varios reportes activos).
// Se desconoce hasta la primera acción de este panel — GET /reports/admin
// no incluye el estado del Service referenciado, así que por defecto se
// asume visible (muestra "Ocultar", nunca "Reactivar" sin confirmarlo).
const serviceStatusById = reactive<Record<string, 'ACTIVE' | 'PAUSED' | 'INACTIVE'>>({})

const STATUS_FILTERS: { label: string; value: ReportStatus | undefined }[] = [
  { label: 'Pendientes', value: 'PENDING' },
  { label: 'En revisión', value: 'IN_REVIEW' },
  { label: 'Resueltos', value: 'RESOLVED' },
  { label: 'Descartados', value: 'DISMISSED' },
  { label: 'Todos', value: undefined },
]

const STATUS_LABELS: Record<ReportStatus, string> = {
  PENDING: 'Pendiente', IN_REVIEW: 'En revisión', RESOLVED: 'Resuelto', DISMISSED: 'Descartado',
}
const STATUS_CLASSES: Record<ReportStatus, string> = {
  PENDING: 'bg-amber-100 text-amber-700',
  IN_REVIEW: 'bg-blue-100 text-blue-700',
  RESOLVED: 'bg-green-100 text-green-700',
  DISMISSED: 'bg-gray-100 text-gray-600',
}
const ENTITY_LABELS: Record<ReportEntityType, string> = {
  CATALOG_ORDER: 'Pedido de catálogo', SERVICE_REQUEST: 'Solicitud de servicio', SERVICE: 'Servicio publicado', ORDER: 'Pedido', GENERAL: 'General',
  PRODUCT: 'Producto del catálogo', COMMERCE: 'Comercio', DELIVERY: 'Entrega',
  POST: 'Publicación', POST_COMMENT: 'Comentario',
}

const headerStats = computed(() => [
  { label: STATUS_FILTERS.find(f => f.value === statusFilter.value)?.label ?? 'Total', value: items.value.length },
])

async function load() {
  loading.value = true
  try {
    items.value = await fetchAllReports(statusFilter.value)
  } finally {
    loading.value = false
  }
}

function setFilter(status: ReportStatus | undefined) {
  statusFilter.value = status
  load()
}

async function setStatus(id: string, status: ReportStatus) {
  processingId.value = id
  try {
    await moderateReport(id, status, notesDraft[id]?.trim() || undefined)
    items.value = items.value.filter(i => i.id !== id)
  } finally {
    processingId.value = null
  }
}

// Oculta el Service reportado (PATCH /services/:id/moderate) sin cerrar el
// reporte en sí — el admin todavía decide por separado si marcarlo resuelto.
// El proveedor NO puede reactivarlo por su cuenta (su propio toggle solo
// alterna ACTIVE↔PAUSED, nunca sale de INACTIVE) — solo otro admin puede,
// desde este mismo panel con "Reactivar servicio".
async function hideReportedService(item: Report) {
  if (!item.entityId) return
  const ok = await confirm({
    title: 'Ocultar servicio',
    message: '¿Ocultar este servicio del catálogo? El proveedor NO podrá reactivarlo por su cuenta — solo un admin podrá revertirlo desde este panel.',
    confirmText: 'Ocultar',
    variant: 'danger',
  })
  if (!ok) return
  hidingServiceId.value = item.id
  try {
    const service = await apiPatch<{ status: 'ACTIVE' | 'PAUSED' | 'INACTIVE' }>(`/services/${item.entityId}/moderate`, { hide: true })
    serviceStatusById[item.id] = service.status
  } finally {
    hidingServiceId.value = null
  }
}

async function unhideReportedService(item: Report) {
  if (!item.entityId) return
  const ok = await confirm({ title: 'Reactivar servicio', message: '¿Reactivar este servicio? Volverá a ser visible en el catálogo.', confirmText: 'Reactivar' })
  if (!ok) return
  hidingServiceId.value = item.id
  try {
    const service = await apiPatch<{ status: 'ACTIVE' | 'PAUSED' | 'INACTIVE' }>(`/services/${item.entityId}/moderate`, { hide: false })
    serviceStatusById[item.id] = service.status
  } finally {
    hidingServiceId.value = null
  }
}

onMounted(load)
</script>
