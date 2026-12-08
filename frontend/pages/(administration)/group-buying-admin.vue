<template>
  <div class="p-6 max-w-6xl mx-auto space-y-6">
    <PageHeader
      title="Compra Agrupada · Administración"
      description="Activa o desactiva el módulo, decide qué comercios participan u organizan y modera campañas."
      :icon="UserGroupIcon"
      :breadcrumb="[{ label: 'Administración' }]"
    />

    <p v-if="error" class="text-sm text-red-600">{{ error }}</p>

    <!-- Interruptor global -->
    <div class="bg-white rounded-2xl border border-gray-200 p-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <p class="font-bold text-gray-900">Módulo {{ moduleEnabled ? 'activado' : 'desactivado' }}</p>
        <p class="text-sm text-gray-500">
          Desactivado, ningún comercio puede crear campañas ni comprometerse; los cierres y cancelaciones siguen disponibles.
        </p>
      </div>
      <button class="btn-primary" :class="moduleEnabled ? '!bg-red-600' : ''" @click="toggleModule">
        {{ moduleEnabled ? 'Desactivar' : 'Activar' }}
      </button>
    </div>

    <div class="flex gap-2 border-b border-gray-200">
      <button
        v-for="t in tabList" :key="t.id"
        class="px-3 py-2 text-sm -mb-px border-b-2"
        :class="tab === t.id ? 'border-blue-600 text-blue-700 font-medium' : 'border-transparent text-gray-500 hover:text-gray-700'"
        @click="switchTab(t.id)"
      >{{ t.label }}</button>
    </div>

    <input
      v-model="search" type="search" class="input-field w-full"
      :placeholder="tab === 'campaigns' ? 'Buscar por título o correo del organizador' : 'Buscar por comercio o correo'"
      @input="onSearch"
    >

    <div v-if="loading" class="space-y-3">
      <div v-for="i in 4" :key="i" class="h-16 bg-gray-100 rounded-2xl animate-pulse" />
    </div>

    <div v-else-if="items.length === 0" class="bg-white rounded-2xl border border-gray-200 p-12 text-center">
      <p class="text-sm text-gray-500">No hay resultados.</p>
    </div>

    <!-- Accesos -->
    <div v-else-if="tab !== 'campaigns'" class="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100">
      <div v-for="a in items" :key="a.id" class="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="text-sm font-bold text-gray-900 truncate">{{ a.commerce.name }}</p>
          <p class="text-xs text-gray-500 truncate">{{ a.commerce.user?.email }} · {{ a.commerce.city || 'Sin ciudad' }}</p>
          <p v-if="a.requestNote" class="text-xs text-gray-400 mt-1">“{{ a.requestNote }}”</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <span class="badge bg-gray-100 text-gray-700">Acceso: {{ levelLabel(a.level) }}</span>
          <span v-if="a.requestedLevel" class="badge bg-amber-100 text-amber-800">
            Solicita: {{ levelLabel(a.requestedLevel) }}
          </span>
          <button v-if="a.requestedLevel" class="btn-primary text-xs" @click="decide(a, a.requestedLevel)">
            Aprobar
          </button>
          <button v-if="a.requestedLevel" class="btn-secondary text-xs" @click="decide(a, a.level)">
            Rechazar
          </button>
          <button v-if="a.level !== 'PARTICIPANT'" class="btn-secondary text-xs" @click="decide(a, 'PARTICIPANT')">
            Solo participar
          </button>
          <button v-if="a.level !== 'ORGANIZER'" class="btn-secondary text-xs" @click="decide(a, 'ORGANIZER')">
            Organizar
          </button>
          <button v-if="a.level !== 'NONE'" class="text-xs text-red-600 hover:underline" @click="decide(a, 'NONE')">
            Revocar
          </button>
        </div>
      </div>
    </div>

    <!-- Campañas -->
    <div v-else class="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100">
      <div v-for="c in items" :key="c.id" class="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="text-sm font-bold text-gray-900 truncate">{{ c.title }}</p>
          <p class="text-xs text-gray-500 truncate">
            {{ c.organizer.firstName }} {{ c.organizer.lastName }} · {{ c.organizer.email }}
          </p>
          <p class="text-xs text-gray-400">
            {{ c.totalQuantity }} {{ c.unit }} · {{ c.pledgesCount }} compromiso(s) · vence {{ new Date(c.deadline).toLocaleDateString('es-VE') }}
          </p>
        </div>
        <div class="flex items-center gap-2">
          <span class="badge bg-gray-100 text-gray-700">{{ c.status }}</span>
          <button v-if="c.status === 'OPEN'" class="text-xs text-red-600 hover:underline" @click="cancelCampaign(c)">
            Cancelar
          </button>
        </div>
      </div>
    </div>

    <div v-if="totalPages > 1" class="flex items-center justify-center gap-3 text-sm">
      <button class="btn-secondary" :disabled="page <= 1" @click="page--; load()">Anterior</button>
      <span class="text-gray-500">Página {{ page }} de {{ totalPages }}</span>
      <button class="btn-secondary" :disabled="page >= totalPages" @click="page++; load()">Siguiente</button>
    </div>

    <!-- Motivo (obligatorio, queda en auditoría) -->
    <TransitionRoot :show="!!pending" as="template">
      <Dialog class="relative z-50" @close="pending = null">
        <div class="fixed inset-0 bg-black/40" />
        <div class="fixed inset-0 flex items-center justify-center p-4">
          <DialogPanel class="bg-white rounded-2xl p-6 w-full max-w-md space-y-3">
            <DialogTitle class="font-bold text-gray-900">{{ pending?.title }}</DialogTitle>
            <p class="text-sm text-gray-500">{{ pending?.message }}</p>
            <textarea
              v-model="reason" rows="3" maxlength="500" class="input-field"
              placeholder="Motivo (mínimo 10 caracteres; queda en auditoría)"
            />
            <p v-if="reasonError" class="text-sm text-red-600">{{ reasonError }}</p>
            <div class="flex justify-end gap-2">
              <button class="btn-secondary" @click="pending = null">Volver</button>
              <button class="btn-primary" :disabled="submitting || reason.trim().length < 10" @click="submitPending">
                {{ submitting ? 'Guardando…' : 'Confirmar' }}
              </button>
            </div>
          </DialogPanel>
        </div>
      </Dialog>
    </TransitionRoot>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: ['auth'] })

import { ref, onMounted } from 'vue'
import { Dialog, DialogPanel, DialogTitle, TransitionRoot } from '@headlessui/vue'
import { UserGroupIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import { useApi } from '~/composables/core/useApi'
import type { GroupBuyingAccessLevel } from '~/composables/commerce/useGroupBuying'

// El guard de rol (SUPERADMIN/ADMIN) vive en middleware/auth.ts (ADMIN_ONLY_ROUTES)
interface AccessRow {
  id: string
  commerceId: string
  level: GroupBuyingAccessLevel
  requestedLevel: GroupBuyingAccessLevel | null
  requestNote: string | null
  commerce: { id: string; name: string; city: string | null; user?: { email: string } }
}
interface CampaignRow {
  id: string
  title: string
  unit: string
  status: string
  deadline: string
  totalQuantity: number
  pledgesCount: number
  organizer: { firstName: string; lastName: string; email: string }
}
type Tab = 'pending' | 'granted' | 'campaigns'

const { get, post, put, patch } = useApi()
const tabList: { id: Tab; label: string }[] = [
  { id: 'pending', label: 'Solicitudes' },
  { id: 'granted', label: 'Comercios con acceso' },
  { id: 'campaigns', label: 'Campañas' },
]

const tab = ref<Tab>('pending')
const items = ref<any[]>([])
const loading = ref(true)
const error = ref<string | null>(null)
const search = ref('')
const page = ref(1)
const totalPages = ref(1)
const moduleEnabled = ref(false)

const pending = ref<{ title: string; message: string; run: (reason: string) => Promise<unknown> } | null>(null)
const reason = ref('')
const reasonError = ref<string | null>(null)
const submitting = ref(false)

function levelLabel(l: GroupBuyingAccessLevel) {
  return { NONE: 'Sin acceso', PARTICIPANT: 'Participar', ORGANIZER: 'Organizar' }[l]
}

async function load() {
  loading.value = true
  error.value = null
  try {
    const params = new URLSearchParams({ page: String(page.value), limit: '20' })
    if (search.value.trim()) params.set('search', search.value.trim())
    if (tab.value !== 'campaigns') params.set('status', tab.value)
    const path = tab.value === 'campaigns' ? 'campaigns' : 'access'
    const res = await get<{ data: any[]; totalPages: number }>(`/admin/group-buying/${path}?${params}`)
    items.value = res.data
    totalPages.value = res.totalPages || 1
  } catch (e: any) {
    error.value = e?.message || 'No se pudo cargar la información.'
  } finally {
    loading.value = false
  }
}

async function loadModule() {
  try {
    moduleEnabled.value = (await get<{ enabled: boolean }>('/admin/group-buying/module')).enabled
  } catch (e: any) {
    error.value = e?.message
  }
}

function switchTab(t: Tab) {
  tab.value = t
  page.value = 1
  load()
}

let timer: ReturnType<typeof setTimeout>
function onSearch() {
  clearTimeout(timer)
  timer = setTimeout(() => { page.value = 1; load() }, 350)
}

function ask(title: string, message: string, run: (reason: string) => Promise<unknown>) {
  reason.value = ''
  reasonError.value = null
  pending.value = { title, message, run }
}

async function submitPending() {
  if (!pending.value) return
  submitting.value = true
  reasonError.value = null
  try {
    await pending.value.run(reason.value.trim())
    pending.value = null
    await Promise.all([load(), loadModule()])
  } catch (e: any) {
    reasonError.value = e?.message || 'No se pudo completar la acción.'
  } finally {
    submitting.value = false
  }
}

function toggleModule() {
  const enable = !moduleEnabled.value
  ask(
    enable ? 'Activar Compra Agrupada' : 'Desactivar Compra Agrupada',
    enable
      ? 'Los comercios con acceso podrán participar u organizar campañas.'
      : 'Se bloquea crear campañas y comprometerse para todos los comercios.',
    r => patch('/admin/group-buying/module', { enabled: enable, reason: r }),
  )
}

function decide(a: AccessRow, level: GroupBuyingAccessLevel) {
  const revoke = level === 'NONE'
  ask(
    revoke ? `Revocar acceso a ${a.commerce.name}` : `Acceso de ${a.commerce.name}: ${levelLabel(level)}`,
    revoke
      ? 'Se cancelarán sus compromisos en campañas abiertas y se le notificará.'
      : 'Se le notificará la decisión al comercio.',
    r => put(`/admin/group-buying/access/${a.commerceId}`, { level, reason: r }),
  )
}

function cancelCampaign(c: CampaignRow) {
  ask(
    `Cancelar "${c.title}"`,
    'La campaña se cancela y se avisa a los comercios comprometidos. No se puede deshacer.',
    r => post(`/admin/group-buying/campaigns/${c.id}/cancel`, { reason: r }),
  )
}

onMounted(() => { load(); loadModule() })
</script>

<style scoped>
.badge { @apply inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium; }
</style>
