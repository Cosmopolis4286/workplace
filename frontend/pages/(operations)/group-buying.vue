<template>
  <div>
    <PageHeader
      title="Compra Agrupada"
      description="Uní volumen con otros comercios para acceder a mejores precios por cantidad"
      :icon="UserGroupIcon"
      :breadcrumb="breadcrumbItems"
    >
      <template v-if="canOrganize" #actions>
        <HeaderActionButton variant="primary" :icon="PlusIcon" @click="showCampaignModal = true">
          Nueva campaña
        </HeaderActionButton>
      </template>
    </PageHeader>

    <div v-if="error" class="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between">
      <p class="text-red-700 text-sm">{{ error }}</p>
      <button class="text-red-500 hover:text-red-700" @click="error = null">
        <XMarkIcon class="h-4 w-4" />
      </button>
    </div>

    <div v-if="booting" class="space-y-3">
      <div v-for="i in 3" :key="i" class="skeleton h-24 rounded-xl" />
    </div>

    <!-- Módulo apagado por administración -->
    <div v-else-if="access && !access.enabled" class="card p-12 text-center">
      <LockClosedIcon class="h-12 w-12 text-gray-300 mx-auto mb-3" />
      <p class="font-medium text-gray-800">Compra Agrupada no está disponible</p>
      <p class="text-sm text-gray-500 mt-1">La administración la tiene desactivada por ahora.</p>
    </div>

    <!-- Comercio sin acceso -->
    <div v-else-if="access && access.level === 'NONE'" class="card p-8 max-w-xl mx-auto text-center">
      <LockClosedIcon class="h-12 w-12 text-gray-300 mx-auto mb-3" />
      <p class="font-medium text-gray-800">Tu comercio aún no tiene acceso</p>
      <p class="text-sm text-gray-500 mt-1">
        La administración decide qué comercios pueden participar u organizar campañas.
      </p>
      <p v-if="access.decisionReason" class="mt-3 text-sm text-amber-700 bg-amber-50 rounded-lg p-3">
        Motivo de la última decisión: {{ access.decisionReason }}
      </p>
      <div v-if="access.requestedLevel" class="mt-4 text-sm text-blue-700 bg-blue-50 rounded-lg p-3">
        Solicitud de {{ levelLabel(access.requestedLevel) }} en revisión.
      </div>
      <div v-else class="mt-4 space-y-3 text-left">
        <select v-model="requestLevel" class="input-field">
          <option value="PARTICIPANT">Quiero participar en campañas</option>
          <option value="ORGANIZER">Quiero organizar campañas</option>
        </select>
        <textarea
          v-model="requestNote" rows="2" maxlength="500" class="input-field"
          placeholder="Cuéntale a la administración por qué (opcional)"
        />
        <button class="btn-primary w-full" :disabled="requesting" @click="handleRequest">
          {{ requesting ? 'Enviando…' : 'Solicitar acceso' }}
        </button>
      </div>
    </div>

    <template v-else-if="access">
      <div
        v-if="access.level === 'PARTICIPANT' && !access.requestedLevel"
        class="mb-4 p-3 bg-gray-50 border border-gray-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-sm"
      >
        <span class="text-gray-600">Puedes participar en campañas. Para organizar necesitas autorización.</span>
        <button class="text-blue-600 hover:underline" @click="requestOrganizer">Solicitar organizar</button>
      </div>
      <p v-else-if="access.requestedLevel" class="mb-4 p-3 bg-blue-50 rounded-lg text-sm text-blue-700">
        Tu solicitud para {{ levelLabel(access.requestedLevel) }} está en revisión.
      </p>

      <div class="flex gap-2 mb-4 border-b border-gray-200">
        <button
          v-for="t in tabs" :key="t.id"
          class="px-3 py-2 text-sm -mb-px border-b-2"
          :class="tab === t.id ? 'border-blue-600 text-blue-700 font-medium' : 'border-transparent text-gray-500 hover:text-gray-700'"
          @click="tab = t.id"
        >{{ t.label }}</button>
      </div>

      <div v-if="loading" class="space-y-3">
        <div v-for="i in 3" :key="i" class="skeleton h-24 rounded-xl" />
      </div>

      <div v-else-if="visibleCampaigns.length === 0" class="card p-12 text-center">
        <UserGroupIcon class="h-12 w-12 text-gray-300 mx-auto mb-3" />
        <p class="text-gray-500">{{ emptyText }}</p>
        <button v-if="tab === 'open' && canOrganize" class="btn-primary mt-4 text-sm" @click="showCampaignModal = true">
          Crear la primera
        </button>
      </div>

      <div v-else class="grid gap-4 sm:grid-cols-2">
        <div v-for="campaign in visibleCampaigns" :key="campaign.id" class="card p-4">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="font-medium text-gray-900 truncate">{{ campaign.title }}</p>
              <p v-if="campaign.description" class="text-sm text-gray-500 line-clamp-2">{{ campaign.description }}</p>
            </div>
            <span class="badge shrink-0" :class="statusClass(campaign.status)">
              {{ campaign.status === 'OPEN' ? daysLeft(campaign.deadline) : statusLabel(campaign.status) }}
            </span>
          </div>

          <div class="mt-3 p-3 bg-gray-50 rounded-lg text-sm space-y-1.5">
            <p class="flex justify-between">
              <span class="text-gray-500">Comprometido</span>
              <span class="font-medium text-gray-800">{{ campaign.totalQuantity }} {{ campaign.unit }}</span>
            </p>
            <p class="flex justify-between">
              <span class="text-gray-500">Precio actual</span>
              <span class="font-medium" :class="campaign.currentUnitPrice != null ? 'text-green-700' : 'text-gray-400'">
                {{ campaign.currentUnitPrice != null ? formatMoney(campaign.currentUnitPrice, campaign.currencyCode) : 'Sin tramo alcanzado' }}
              </span>
            </p>
            <p v-if="campaign.myPledgeQuantity" class="flex justify-between">
              <span class="text-gray-500">Mi compromiso</span>
              <span class="font-medium text-blue-700">{{ campaign.myPledgeQuantity }} {{ campaign.unit }}</span>
            </p>
            <template v-if="campaign.status === 'OPEN'">
              <p v-if="campaign.nextTier" class="text-xs text-blue-600">
                Faltan {{ campaign.nextTier.unitsToUnlock }} {{ campaign.unit }} para {{ formatMoney(campaign.nextTier.unitPrice, campaign.currencyCode) }}
              </p>
              <p v-else class="text-xs text-green-600">Mejor tramo de precio alcanzado 🎉</p>
            </template>
            <p v-if="campaign.isOrganizer" class="text-xs text-gray-400">
              {{ campaign.pledgesCount ?? 0 }} comercio(s) comprometido(s)
            </p>
          </div>

          <div v-if="campaign.status === 'OPEN'" class="mt-3 flex flex-wrap gap-2">
            <button class="btn-primary text-xs flex-1" @click="openPledgeModal(campaign)">
              {{ campaign.myPledgeQuantity ? 'Cambiar cantidad' : 'Comprometer cantidad' }}
            </button>
            <button
              v-if="campaign.myPledgeQuantity" class="btn-secondary text-xs"
              @click="handleCancelPledge(campaign)"
            >Retirar</button>
            <button
              v-if="campaign.isOrganizer && (campaign.pledgesCount ?? 0) > 0"
              class="btn-secondary text-xs" @click="handleClose(campaign)"
            >Cerrar campaña</button>
            <button v-if="campaign.isOrganizer" class="text-xs text-red-500 hover:text-red-700 px-2" @click="handleCancel(campaign)">
              Cancelar
            </button>
          </div>
          <div v-else-if="campaign.status === 'CLOSED' && campaign.isOrganizer" class="mt-3">
            <button class="btn-primary text-xs w-full" @click="handleFulfill(campaign)">Marcar como cumplida</button>
          </div>
        </div>
      </div>
    </template>

    <GroupBuyingCampaignModal :is-open="showCampaignModal" @close="showCampaignModal = false" @created="refresh" />
    <GroupBuyingPledgeModal :is-open="showPledgeModal" :campaign="selectedCampaign" @close="showPledgeModal = false" @pledged="refresh" />
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { ref, computed, onMounted } from 'vue'
import { UserGroupIcon, PlusIcon, XMarkIcon, LockClosedIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import HeaderActionButton from '~/components/ui/HeaderActionButton.vue'
import GroupBuyingCampaignModal from '~/components/modals/GroupBuyingCampaignModal.vue'
import GroupBuyingPledgeModal from '~/components/modals/GroupBuyingPledgeModal.vue'
import {
  useGroupBuying,
  type GroupBuyingCampaign,
  type GroupBuyingCampaignStatus,
  type GroupBuyingAccessLevel,
} from '~/composables/commerce/useGroupBuying'
import { useConfirm } from '~/composables/ui/useConfirm'

const {
  campaigns, organized, joined, loading, error, access,
  loadCampaigns, loadAccess, loadMine, requestAccess,
  closeCampaign, cancelCampaign, fulfillCampaign, cancelPledge,
} = useGroupBuying()
const { confirm } = useConfirm()

const showCampaignModal = ref(false)
const showPledgeModal = ref(false)
const selectedCampaign = ref<GroupBuyingCampaign | null>(null)
const booting = ref(true)
const tab = ref<'open' | 'organized' | 'joined'>('open')
const requestLevel = ref<GroupBuyingAccessLevel>('PARTICIPANT')
const requestNote = ref('')
const requesting = ref(false)

const breadcrumbItems = [{ label: 'Dashboard', to: '/' }, { label: 'Compra Agrupada' }]

const canOrganize = computed(() => !!access.value?.enabled && access.value.level === 'ORGANIZER')
const tabs = computed(() => {
  const t: { id: 'open' | 'organized' | 'joined'; label: string }[] = [{ id: 'open', label: 'Abiertas' }]
  if (canOrganize.value) t.push({ id: 'organized', label: 'Organizadas por mí' })
  t.push({ id: 'joined', label: 'Mis compromisos' })
  return t
})
const visibleCampaigns = computed(() =>
  tab.value === 'open' ? campaigns.value : tab.value === 'organized' ? organized.value : joined.value
)
const emptyText = computed(() =>
  tab.value === 'open' ? 'No hay campañas de compra agrupada abiertas'
    : tab.value === 'organized' ? 'Aún no has organizado campañas'
    : 'Aún no te has comprometido en ninguna campaña'
)

function levelLabel(l: GroupBuyingAccessLevel) {
  return l === 'ORGANIZER' ? 'organizar campañas' : 'participar en campañas'
}
function statusLabel(s: GroupBuyingCampaignStatus) {
  return { OPEN: 'Abierta', CLOSED: 'Cerrada', FULFILLED: 'Cumplida', CANCELLED: 'Cancelada' }[s]
}
function statusClass(s: GroupBuyingCampaignStatus) {
  return {
    OPEN: 'bg-blue-100 text-blue-800', CLOSED: 'bg-amber-100 text-amber-800',
    FULFILLED: 'bg-green-100 text-green-800', CANCELLED: 'bg-gray-200 text-gray-600',
  }[s]
}

async function refresh() {
  await Promise.all([loadCampaigns(), loadMine()])
}

async function init() {
  booting.value = true
  const a = await loadAccess()
  if (a?.enabled && a.level !== 'NONE') await refresh()
  booting.value = false
}

async function handleRequest() {
  requesting.value = true
  await requestAccess(requestLevel.value, requestNote.value.trim() || undefined)
  requesting.value = false
}

async function requestOrganizer() {
  await confirm({
    title: 'Solicitar organizar campañas',
    message: 'La administración revisará tu solicitud y te notificará la decisión.',
    confirmText: 'Enviar solicitud',
    variant: 'primary',
    onConfirm: async () => {
      if (!(await requestAccess('ORGANIZER'))) return error.value ?? 'No se pudo enviar la solicitud'
    },
  })
}

function openPledgeModal(campaign: GroupBuyingCampaign) {
  selectedCampaign.value = campaign
  showPledgeModal.value = true
}

async function handleCancelPledge(campaign: GroupBuyingCampaign) {
  await confirm({
    title: 'Retirar compromiso',
    message: `Retirarás tu compromiso de ${campaign.myPledgeQuantity} ${campaign.unit} en "${campaign.title}".`,
    confirmText: 'Retirar',
    cancelText: 'Volver',
    variant: 'warning',
    onConfirm: async () => {
      if (!(await cancelPledge(campaign.id))) return error.value ?? 'No se pudo retirar el compromiso'
      await refresh()
    },
  })
}

async function handleClose(campaign: GroupBuyingCampaign) {
  await confirm({
    title: 'Cerrar campaña',
    message: `Se cerrará "${campaign.title}": se cobrará la comisión de plataforma y no se podrán agregar más compromisos.`,
    confirmText: 'Cerrar campaña',
    variant: 'warning',
    onConfirm: async () => {
      if (!(await closeCampaign(campaign.id))) return error.value ?? 'No se pudo cerrar la campaña'
      await refresh()
    },
  })
}

async function handleFulfill(campaign: GroupBuyingCampaign) {
  await confirm({
    title: 'Marcar como cumplida',
    message: `Confirma que la compra de "${campaign.title}" ya se realizó y se entregó a los comercios.`,
    confirmText: 'Marcar cumplida',
    variant: 'primary',
    onConfirm: async () => {
      if (!(await fulfillCampaign(campaign.id))) return error.value ?? 'No se pudo completar la campaña'
      await refresh()
    },
  })
}

async function handleCancel(campaign: GroupBuyingCampaign) {
  await confirm({
    title: 'Cancelar campaña',
    message: `Se cancelará "${campaign.title}" y se avisará a los comercios comprometidos. Esta acción no se puede deshacer.`,
    confirmText: 'Cancelar campaña',
    cancelText: 'Volver',
    variant: 'danger',
    onConfirm: async () => {
      if (!(await cancelCampaign(campaign.id))) return error.value ?? 'No se pudo cancelar la campaña'
      await refresh()
    },
  })
}

function daysLeft(deadline: string) {
  const days = Math.ceil((new Date(deadline).getTime() - Date.now()) / 86_400_000)
  if (days <= 0) return 'Vence hoy'
  return `${days} día${days === 1 ? '' : 's'}`
}

function formatMoney(amount: number, currencyCode: string) {
  return new Intl.NumberFormat('es-VE', { style: 'currency', currency: currencyCode }).format(amount)
}

onMounted(init)
</script>

<style scoped>
.badge { @apply inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium; }
.skeleton { @apply bg-gray-200 animate-pulse; }
</style>
