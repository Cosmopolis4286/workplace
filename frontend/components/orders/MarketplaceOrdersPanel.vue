<template>
  <div class="card overflow-hidden">
    <div class="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
      <div class="flex items-center gap-2">
        <span class="text-base">🛒</span>
        <h2 class="text-sm font-semibold text-gray-900">Pedidos del Marketplace</h2>
        <span v-if="pending > 0" class="badge bg-red-100 text-red-700 animate-pulse">{{ pending }} nuevos</span>
      </div>
      <div class="flex items-center gap-2">
        <select v-model="statusFilter" class="input-field text-xs py-1 w-auto" @change="load">
          <option value="">Todos</option>
          <option value="PENDING">Pendiente</option>
          <option value="SEEN">Visto</option>
          <option value="CONTACTED">Contactado</option>
          <option value="CLOSED">Cerrado</option>
        </select>
        <button class="p-1.5 hover:bg-gray-100 rounded-lg transition-colors" @click="load">
          <ArrowPathIcon class="h-4 w-4 text-gray-400" :class="{ 'animate-spin': loading }" />
        </button>
      </div>
    </div>

    <div v-if="loading" class="divide-y divide-gray-100">
      <div v-for="i in 3" :key="i" class="p-4 flex items-center gap-4">
        <div class="skeleton h-9 w-9 rounded-full flex-shrink-0" />
        <div class="flex-1 space-y-2"><div class="skeleton h-4 w-40 rounded" /><div class="skeleton h-3 w-56 rounded" /></div>
      </div>
    </div>

    <div v-else-if="!orders.length" class="p-10 text-center">
      <span class="text-3xl block mb-2">🛍️</span>
      <p class="text-sm text-gray-400">No hay pedidos del marketplace{{ statusFilter ? ' con este filtro' : '' }}</p>
    </div>

    <div v-else class="divide-y divide-gray-100">
      <div v-for="mo in orders" :key="mo.id" class="p-4 flex items-start gap-3 hover:bg-gray-50 transition-colors group">
        <div class="h-9 w-9 rounded-full bg-orange-100 flex items-center justify-center flex-shrink-0 font-bold text-sm text-orange-700">
          {{ mo.buyerName.charAt(0).toUpperCase() }}
        </div>
        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <p class="text-sm font-semibold text-gray-900 truncate">{{ mo.buyerName }}</p>
            <span class="badge" :class="MKT_STATUS_CLASSES[mo.status]">{{ MKT_STATUS_LABELS[mo.status] }}</span>
          </div>
          <p class="text-xs text-gray-500 truncate">{{ itemsSummary(mo) }}</p>
          <p v-if="mo.address" class="text-xs text-gray-400 mt-0.5">📍 {{ mo.address }}{{ mo.city ? `, ${mo.city}` : '' }}</p>
          <!-- Reparto de la plataforma: visible siempre (en el móvil no hay hover). -->
          <div v-if="mo.deliveryType === 'HOME_DELIVERY' && mo.status !== 'CLOSED' && mo.status !== 'CANCELLED' && (platformDeliveryEnabled || mo.platformDelivery)" class="mt-2">
            <p v-if="mo.platformDelivery && mo.platformDelivery.status !== 'CANCELLED'" class="text-xs text-gray-700">
              🛵 {{ mo.platformDelivery.label }}<template v-if="mo.platformDelivery.driverName"> · {{ mo.platformDelivery.driverName }}</template>
            </p>
            <button
              v-else
              class="text-xs px-2.5 py-1 rounded-lg font-semibold bg-orange-500 hover:bg-orange-600 text-white disabled:opacity-50"
              :disabled="requestingId === mo.id"
              title="Un repartidor aprobado de WorkPlace toma el envío; gana la tarifa de la zona"
              @click="requestDelivery(mo)"
            >{{ requestingId === mo.id ? 'Pidiendo…' : mo.platformDelivery ? 'Pedir repartidor otra vez' : '🛵 Pedir repartidor' }}</button>
          </div>
          <ConversationChat
            v-if="chatOrderId === mo.id && currentUserId"
            class="mt-3"
            thread-type="CATALOG_ORDER"
            :thread-id="mo.id"
            :current-user-id="currentUserId"
            :title="`Chat con ${mo.buyerName}`"
            hint="Coordina la entrega por aquí. Por seguridad no se comparten teléfonos ni correos."
          />
        </div>
        <div class="flex-shrink-0 text-right space-y-1">
          <p v-if="mo.totalEstimate" class="text-sm font-bold text-gray-900">${{ formatPrice(mo.totalEstimate) }}</p>
          <p class="text-xs text-gray-400">
            {{ MKT_DELIVERY_LABELS[mo.deliveryType] }}<template v-if="mo.deliveryZone"> · {{ mo.deliveryZone }}</template><template v-if="pickupWindowLabel(mo.pickupWindow)"> · {{ pickupWindowLabel(mo.pickupWindow) }}</template>
          </p>
          <p v-if="mo.deliveryFee != null" class="text-xs text-gray-500">
            Envío: {{ Number(mo.deliveryFee) > 0 ? formatFee(mo.deliveryFee) : 'gratis' }}
          </p>
          <p class="text-[10px] text-gray-400">{{ formatDateTimeShort(mo.createdAt) }}</p>
        </div>
        <div class="flex-shrink-0 flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            v-if="mo.status === 'CONTACTED' && !mo.commerceCompletedAt"
            class="text-xs px-2 py-1 rounded-lg font-medium transition-colors bg-gray-100 hover:bg-gray-200 text-gray-700 disabled:opacity-50"
            :disabled="updatingId === mo.id"
            title="El comprador tiene 72 h para confirmar o reportar un problema; si no, se cierra solo"
            @click="markDelivered(mo.id)"
          >Marcar entregado</button>
          <span v-else-if="mo.status === 'CONTACTED'" class="text-[10px] text-gray-500 text-center">Entregado · esperando al comprador</span>
          <button
            v-for="ns in MKT_NEXT_STATUS[mo.status]"
            :key="ns"
            class="text-xs px-2 py-1 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            :class="ns === 'CLOSED' ? 'bg-gray-100 hover:bg-gray-200 text-gray-700' : 'bg-red-100 hover:bg-red-200 text-red-700'"
            :disabled="updatingId === mo.id"
            @click="updateStatus(mo.id, ns)"
          >{{ MKT_STATUS_LABELS[ns] }}</button>
          <NuxtLink
            v-if="mo.delivery"
            to="/delivery"
            class="text-xs px-2 py-1 rounded-lg font-medium bg-purple-100 hover:bg-purple-200 text-purple-700 text-center transition-colors"
            title="Esta entrega ya está en el módulo de Entregas"
          >Ver entrega</NuxtLink>
          <button
            v-else-if="mo.deliveryType === 'HOME_DELIVERY' && mo.address && ['PENDING', 'SEEN', 'CONTACTED'].includes(mo.status)"
            class="text-xs px-2 py-1 rounded-lg font-medium bg-purple-100 hover:bg-purple-200 text-purple-700 transition-colors disabled:opacity-50"
            :disabled="creatingDeliveryId === mo.id"
            title="Genera la entrega con la dirección y el total del pedido, lista para asignar a un repartidor"
            @click="createDelivery(mo)"
          >{{ creatingDeliveryId === mo.id ? 'Creando…' : 'Crear entrega' }}</button>
          <button
            class="text-xs px-2 py-1 rounded-lg font-medium bg-blue-100 hover:bg-blue-200 text-blue-700 transition-colors"
            @click="chatOrderId = chatOrderId === mo.id ? null : mo.id"
          >{{ chatOrderId === mo.id ? 'Cerrar chat' : 'Chat' }}</button>
          <button
            v-if="mo.requesterId && mo.status !== 'CLOSED'"
            class="text-xs px-2 py-1 rounded-lg font-medium bg-gray-100 hover:bg-gray-200 text-gray-500 transition-colors"
            title="Dejar de recibir pedidos de este comprador"
            @click="blockBuyer(mo)"
          >Bloquear comprador</button>
        </div>
      </div>
    </div>

    <details v-if="blocked.length" class="px-5 py-3 border-t border-gray-100">
      <summary class="text-xs font-medium text-gray-500 cursor-pointer">Compradores bloqueados ({{ blocked.length }})</summary>
      <ul class="mt-2 space-y-1">
        <li v-for="b in blocked" :key="b.userId" class="flex items-center justify-between gap-2 text-xs text-gray-600">
          <span class="truncate">{{ blockedName(b) }}<template v-if="b.reason"> · {{ b.reason }}</template></span>
          <button class="text-red-600 hover:underline flex-shrink-0" @click="unblockBuyer(b.userId)">Desbloquear</button>
        </li>
      </ul>
    </details>

    <div v-if="totalPages > 1" class="px-5 py-3 border-t border-gray-100 flex items-center justify-between">
      <span class="text-xs text-gray-400">Página {{ page }} de {{ totalPages }}</span>
      <div class="flex gap-2">
        <button class="btn-secondary text-xs px-2 py-1" :disabled="page <= 1" @click="changePage(page - 1)">‹</button>
        <button class="btn-secondary text-xs px-2 py-1" :disabled="page >= totalPages" @click="changePage(page + 1)">›</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { ArrowPathIcon } from '@heroicons/vue/24/outline'
import { OfflineQueuedError, useApi } from '~/composables/core/useApi'
import { useToast } from '~/composables/ui/useToast'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { useDateFormat } from '~/composables/core/useDateFormat'
import ConversationChat from '~/components/conversations/ConversationChat.vue'
import { pickupWindowLabel } from '~/utils/pickupWindows'
import { useAuth } from '~/composables/auth/useAuth'
import { useConfirm } from '~/composables/ui/useConfirm'

const { user: authUser } = useAuth()
const currentUserId = computed(() => authUser.value?.id ?? '')
const chatOrderId = ref<string | null>(null)

type MktOrderStatus = 'PENDING' | 'SEEN' | 'CONTACTED' | 'CLOSED' | 'CANCELLED'
type MktDeliveryType = 'HOME_DELIVERY' | 'PICKUP' | 'DIGITAL'
interface MktOrderItem { productId: string; productName: string; unitPrice: number; quantity: number; isBundle: boolean }
interface MktOrder { id: string; delivery?: { id: string; status: string } | null; requesterId?: string | null; pickupWindow?: string | null; commerceCompletedAt?: string | null; items: MktOrderItem[]; deliveryType: MktDeliveryType; address?: string; city?: string; buyerName: string; buyerPhone: string; buyerEmail?: string; notes?: string; totalEstimate?: number; deliveryZone?: string | null; deliveryFee?: number | string | null; status: MktOrderStatus; createdAt: string; platformDelivery?: { status: string; label: string; driverName: string | null } | null }

function itemsSummary(order: MktOrder): string {
  if (!order.items?.length) return ''
  if (order.items.length === 1) return `${order.items[0].productName} × ${order.items[0].quantity}`
  const totalQty = order.items.reduce((sum, i) => sum + i.quantity, 0)
  return `${totalQty} productos (${order.items.length} tipos)`
}

const MKT_STATUS_LABELS: Record<MktOrderStatus, string>  = { PENDING: 'Pendiente', SEEN: 'Visto', CONTACTED: 'Contactado', CLOSED: 'Cerrado', CANCELLED: 'Cancelado' }
const MKT_STATUS_CLASSES: Record<MktOrderStatus, string>  = { PENDING: 'bg-orange-100 text-orange-700', SEEN: 'bg-blue-100 text-blue-700', CONTACTED: 'bg-green-100 text-green-700', CLOSED: 'bg-gray-100 text-gray-500', CANCELLED: 'bg-red-100 text-red-600' }
const MKT_NEXT_STATUS: Record<MktOrderStatus, MktOrderStatus[]> = { PENDING: ['SEEN', 'CONTACTED'], SEEN: ['CONTACTED'], CONTACTED: [], CLOSED: [], CANCELLED: [] }
const MKT_DELIVERY_LABELS: Record<MktDeliveryType, string> = { HOME_DELIVERY: '🛵 Domicilio', PICKUP: '🏪 Recoger', DIGITAL: '💻 Digital' }

const { formatDateTimeShort } = useDateFormat()

const orders = ref<MktOrder[]>([])
const loading = ref(false)
const page = ref(1)
const totalPages = ref(1)
const statusFilter = ref('')
const pending = computed(() => orders.value.filter(o => o.status === 'PENDING').length)

async function load() {
  loading.value = true
  try {
    const params = new URLSearchParams({ page: String(page.value), limit: '50' })
    if (statusFilter.value) params.set('status', statusFilter.value)
    const { get } = useApi()
    const res = await get<{ data: MktOrder[]; totalPages: number; platformDeliveryEnabled?: boolean }>(`/catalog/orders/mine?${params}`)
    orders.value = res.data; totalPages.value = res.totalPages
    platformDeliveryEnabled.value = res.platformDeliveryEnabled === true
  } catch { } finally { loading.value = false }
}

const platformDeliveryEnabled = ref(false)
const requestingId = ref<string | null>(null)
async function requestDelivery(mo: MktOrder) {
  if (requestingId.value) return
  requestingId.value = mo.id
  try {
    const { post } = useApi()
    const res = await post<{ data: MktOrder['platformDelivery'] }>(`/catalog/orders/${mo.id}/request-delivery`, {})
    mo.platformDelivery = res.data
    useToast().success('Repartidor solicitado', 'Avisamos a los repartidores disponibles. Te llega un aviso cuando alguien lo tome.')
  } catch (err) {
    useToast().error('No se pudo pedir el repartidor', getApiErrorMessage(err, 'Intenta de nuevo'))
  } finally {
    requestingId.value = null
  }
}

const updatingId = ref<string | null>(null)
async function updateStatus(id: string, status: MktOrderStatus) {
  if (updatingId.value) return
  updatingId.value = id
  try {
    const { patch } = useApi()
    await patch(`/catalog/orders/${id}/status`, { status })
    const o = orders.value.find(o => o.id === id)
    if (o) o.status = status
  } catch { } finally {
    updatingId.value = null
  }
}

// El cierre (CLOSED) lo hace el comprador o el cierre automático; el comercio
// solo avisa que entregó.
async function markDelivered(id: string) {
  if (updatingId.value) return
  updatingId.value = id
  const o = orders.value.find(o => o.id === id)
  try {
    const { patch } = useApi()
    // Sin señal queda en cola y se envía al volver (es idempotente).
    await patch(`/catalog/orders/${id}/delivered`, {}, { queueIfOffline: 'Marcar pedido entregado' })
    if (o) o.commerceCompletedAt = new Date().toISOString()
  } catch (err) {
    if (err instanceof OfflineQueuedError) {
      if (o) o.commerceCompletedAt = new Date().toISOString()
      useToast().info('Sin conexión', 'Se marcará como entregado cuando vuelva la señal.')
    }
  } finally {
    updatingId.value = null
  }
}

// Genera la entrega del pedido (dirección, total y detalle ya copiados); el
// comercio solo le asigna repartidor desde Entregas.
const creatingDeliveryId = ref<string | null>(null)
async function createDelivery(mo: MktOrder) {
  if (creatingDeliveryId.value) return
  creatingDeliveryId.value = mo.id
  try {
    const { post } = useApi()
    const created = await post<{ id: string; status: string }>(`/delivery/from-catalog-order/${mo.id}`, {})
    mo.delivery = { id: created.id, status: created.status }
    useToast().success('Entrega creada', 'Asígnale un repartidor desde Entregas.')
  } catch (err) {
    useToast().error('No se pudo crear la entrega', getApiErrorMessage(err, 'Inténtalo de nuevo'))
  } finally {
    creatingDeliveryId.value = null
  }
}

// ─── Compradores bloqueados ──────────────────────────────────────────────────
interface BlockedBuyer { userId: string; reason?: string | null; user?: { username?: string | null; firstName?: string | null; lastName?: string | null } | null }
const blocked = ref<BlockedBuyer[]>([])
const { confirm } = useConfirm()

function blockedName(b: BlockedBuyer): string {
  const u = b.user
  return u?.username || [u?.firstName, u?.lastName].filter(Boolean).join(' ') || 'Comprador'
}

async function loadBlocked() {
  try {
    const { get } = useApi()
    const res = await get<{ data: BlockedBuyer[] }>('/catalog/blocked-buyers')
    blocked.value = res.data ?? []
  } catch { blocked.value = [] }
}

async function blockBuyer(mo: MktOrder) {
  await confirm({
    title: 'Bloquear comprador',
    message: `${mo.buyerName} ya no podrá hacerte pedidos nuevos. Sus pedidos anteriores no cambian y no se le avisa el motivo. Puedes desbloquearlo cuando quieras.`,
    confirmText: 'Bloquear',
    variant: 'danger',
    reason: { label: 'Motivo (opcional, solo lo ves tú)', maxLength: 200 },
    onConfirm: async (reason) => {
      try {
        const { post } = useApi()
        await post(`/catalog/orders/${mo.id}/block-buyer`, { reason })
        useToast().success('Comprador bloqueado')
        await loadBlocked()
      } catch (e: any) {
        return e?.message || 'No se pudo bloquear al comprador'
      }
    },
  })
}

async function unblockBuyer(userId: string) {
  try {
    const { del } = useApi()
    await del(`/catalog/blocked-buyers/${userId}`)
    blocked.value = blocked.value.filter(b => b.userId !== userId)
  } catch { useToast().error('No se pudo desbloquear') }
}

function formatFee(fee: number | string) { return '$' + Number(fee).toFixed(2) }
function changePage(p: number) { page.value = p; load() }
function formatPrice(p: number) { return new Intl.NumberFormat('es-CO', { minimumFractionDigits: 0 }).format(p) }

onMounted(() => { load(); loadBlocked() })
</script>
