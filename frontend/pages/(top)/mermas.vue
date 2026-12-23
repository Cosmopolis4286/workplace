<template>
  <div class="p-6 max-w-4xl mx-auto space-y-4">
    <PageHeader
      title="Vencimientos y mermas"
      description="Lo que está por vencer y lo que ya se perdió. Registrar una merma baja el inventario y deja anotado cuánto costó."
      :icon="ClockIcon"
      :breadcrumb="[{ label: 'Mi negocio' }]"
    >
      <template v-if="canEdit" #actions>
        <HeaderActionButton variant="primary" :icon="PlusIcon" @click="openForm()">Registrar merma</HeaderActionButton>
      </template>
    </PageHeader>

    <SectionTabs v-model="tab" :tabs="tabs" label="Vencimientos y mermas" />
    <p v-if="error" class="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{{ error }}</p>

    <!-- Registrar -->
    <form v-if="showForm" class="card p-5 space-y-3" @submit.prevent="submit">
      <div class="grid sm:grid-cols-2 gap-3">
        <label class="text-xs font-semibold text-gray-600 sm:col-span-2">
          <span class="block mb-1">Producto</span>
          <select v-model="form.productId" class="input-field" required>
            <option value="" disabled>Elige un producto</option>
            <option v-for="p in products" :key="p.id" :value="p.id">{{ p.name }} — hay {{ qty(p) }}</option>
          </select>
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Cantidad perdida{{ selected ? ` (${selected.unit})` : '' }}</span>
          <input v-model="form.quantity" class="input-field" inputmode="decimal" placeholder="1" required>
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Qué pasó</span>
          <select v-model="form.reason" class="input-field">
            <option v-for="r in LOSS_REASONS" :key="r.value" :value="r.value">{{ r.label }}</option>
          </select>
        </label>
        <label class="text-xs font-semibold text-gray-600 sm:col-span-2">
          <span class="block mb-1">Nota <span class="font-normal text-gray-400">(opcional)</span></span>
          <input v-model="form.note" class="input-field" maxlength="300" placeholder="Ej. se cortó la luz y se descongeló">
        </label>
      </div>
      <p v-if="costPreview !== null" class="text-sm text-gray-600">Se pierde unos <strong class="text-gray-900">{{ usd(costPreview) }}</strong> al costo del producto.</p>
      <p v-if="formError" class="text-sm text-red-600">{{ formError }}</p>
      <div class="flex gap-2 justify-end">
        <button type="button" class="btn-secondary" @click="showForm = false">Cancelar</button>
        <button type="submit" class="btn-primary" :disabled="saving || !canSubmit">{{ saving ? 'Guardando…' : 'Registrar merma' }}</button>
      </div>
    </form>

    <div v-if="loading" class="space-y-3"><div v-for="i in 3" :key="i" class="skeleton h-20 rounded-xl" /></div>

    <!-- Por vencer -->
    <template v-else-if="tab === 'expiring'">
      <div v-if="!expiring.length" class="card p-10 text-center">
        <ClockIcon class="h-12 w-12 text-gray-300 mx-auto mb-3" />
        <p class="font-medium text-gray-800">Nada vencido ni por vencer</p>
        <p class="text-sm text-gray-500 mt-1">Ponle «Vence el» a lo perecedero al editar el producto y aquí te avisamos con tiempo.</p>
      </div>
      <ul v-else class="space-y-3">
        <li v-for="e in expiring" :key="e.productId" class="card p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="font-semibold text-gray-900">{{ e.name }}</p>
            <p class="text-xs text-gray-500">{{ formatQty(e.quantity) }} {{ e.unit }} · {{ usd(e.costAtRiskUsd) }} al costo</p>
          </div>
          <div class="flex items-center gap-2">
            <span class="text-xs font-semibold px-2 py-0.5 rounded-full" :class="e.state === 'EXPIRED' ? 'bg-red-100 text-red-800' : 'bg-orange-100 text-orange-800'">{{ expiryLabel(e.daysLeft) }}</span>
            <button v-if="canEdit" class="btn-secondary text-sm" @click="openForm(e.productId, e.quantity, e.state === 'EXPIRED' ? 'EXPIRED' : 'SPOILED')">Registrar merma</button>
          </div>
        </li>
      </ul>
    </template>

    <!-- Historial -->
    <template v-else>
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-1">
          <button class="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50" aria-label="Mes anterior" @click="move(-1)"><ChevronLeftIcon class="h-4 w-4" /></button>
          <span class="px-2 text-sm font-medium text-gray-700 capitalize min-w-[8.5rem] text-center">{{ monthLabel(month) }}</span>
          <button class="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-40" aria-label="Mes siguiente" :disabled="month >= currentMonth" @click="move(1)"><ChevronRightIcon class="h-4 w-4" /></button>
        </div>
        <p class="text-sm text-gray-600">Perdido en el mes: <strong class="text-gray-900">{{ usd(history.totalCostUsd) }}</strong></p>
      </div>
      <div v-if="history.byReason.length" class="flex flex-wrap gap-2">
        <span v-for="r in history.byReason" :key="r.reason" class="text-xs px-2.5 py-1 rounded-full bg-gray-100 text-gray-700">{{ lossReasonLabel(r.reason) }}: {{ usd(r.costUsd) }}</span>
      </div>
      <p v-if="!history.data.length" class="card p-10 text-center text-sm text-gray-500">No hay mermas registradas este mes.</p>
      <ul v-else class="space-y-2">
        <li v-for="l in history.data" :key="l.id" class="card p-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p class="font-medium text-gray-900">{{ l.productName }} <span class="text-gray-400 font-normal">· {{ formatQty(l.quantity) }} {{ l.unit }}</span></p>
            <p class="text-xs text-gray-500">{{ lossReasonLabel(l.reason) }} · {{ new Date(l.lostAt).toLocaleDateString('es-VE', { day: 'numeric', month: 'long' }) }}<span v-if="l.note"> · {{ l.note }}</span></p>
          </div>
          <span class="text-sm font-semibold text-gray-800">{{ usd(l.costUsd) }}</span>
        </li>
      </ul>
    </template>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ChevronLeftIcon, ChevronRightIcon, ClockIcon, PlusIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import HeaderActionButton from '~/components/ui/HeaderActionButton.vue'
import SectionTabs, { type SectionTab } from '~/components/ui/SectionTabs.vue'
import { useApi } from '~/composables/core/useApi'
import { useToast } from '~/composables/ui/useToast'
import { usePermissions } from '~/composables/users/usePermissions'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { availableStock, formatQty } from '~/utils/stockQty'
import { LOSS_REASONS, expiryLabel, lossReasonLabel } from '~/utils/expiry'
import { monthLabel, shiftMonth } from '~/utils/incomeStatement'

interface Expiring { productId: string; name: string; unit: string; quantity: number; daysLeft: number; state: 'EXPIRED' | 'SOON'; costAtRiskUsd: number }
interface Loss { id: string; productName: string; unit: string; quantity: number; reason: string; note: string | null; lostAt: string; costUsd: number }
interface History { data: Loss[]; totalCostUsd: number; byReason: { reason: string; costUsd: number; count: number }[] }
interface ProductRow { id: string; name: string; unit: string; stock: number; stockFraction?: number | string | null; cost: number; isBundle?: boolean }

const { get, post } = useApi()
const toast = useToast()
const { can } = usePermissions()
const canEdit = computed(() => can('inventory:edit'))

const tabs: SectionTab[] = [{ id: 'expiring', label: 'Por vencer' }, { id: 'history', label: 'Mermas' }]
const route = useRoute()
const router = useRouter()
const initial = String(route.query.tab ?? '')
const tab = ref(tabs.some(t => t.id === initial) ? initial : 'expiring')
watch(tab, id => router.replace({ query: { ...route.query, tab: id } }))

const currentMonth = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' }).slice(0, 7)
const month = ref(currentMonth)
const expiring = ref<Expiring[]>([])
const history = ref<History>({ data: [], totalCostUsd: 0, byReason: [] })
const products = ref<ProductRow[]>([])
const loading = ref(true)
const error = ref<string | null>(null)

const usd = (n: number) => '$' + n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const qty = (p: ProductRow) => `${formatQty(availableStock(p))} ${p.unit}`

const showForm = ref(false)
const saving = ref(false)
const formError = ref<string | null>(null)
const form = reactive({ productId: '', quantity: '', reason: 'EXPIRED', note: '' })
const selected = computed(() => products.value.find(p => p.id === form.productId) ?? null)
const num = (v: string) => Number(String(v).replace(',', '.'))
const canSubmit = computed(() => !!selected.value && Number.isFinite(num(form.quantity)) && num(form.quantity) > 0)
const costPreview = computed(() => (selected.value && canSubmit.value ? Math.round(num(form.quantity) * Number(selected.value.cost) * 100) / 100 : null))

function openForm(productId = '', quantity = 0, reason = 'EXPIRED') {
  Object.assign(form, { productId, quantity: quantity ? String(quantity) : '', reason, note: '' })
  formError.value = null
  showForm.value = true
}

// Si se cambia de mes rápido, la respuesta vieja no pisa la nueva.
let seq = 0
async function loadHistory() {
  const mine = ++seq
  try {
    const res = await get<History>(`/stock-losses?month=${month.value}`)
    if (mine === seq) history.value = res
  } catch (e) {
    if (mine === seq) error.value = getApiErrorMessage(e, 'No se pudo cargar el historial')
  }
}

async function loadAll() {
  loading.value = true
  error.value = null
  try {
    const [exp, prods] = await Promise.all([
      get<{ data: Expiring[] }>('/stock-losses/expiring'),
      get<ProductRow[]>('/menu/products/export').catch(() => [] as ProductRow[]),
      loadHistory(),
    ])
    expiring.value = exp.data
    products.value = (prods ?? []).filter(p => !p.isBundle && availableStock(p) > 0)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudieron cargar los vencimientos')
  } finally {
    loading.value = false
  }
}

async function submit() {
  if (!canSubmit.value || saving.value || !selected.value) return
  saving.value = true
  formError.value = null
  try {
    await post('/stock-losses', {
      productId: selected.value.id,
      quantity: num(form.quantity),
      reason: form.reason,
      note: form.note.trim() || undefined,
    })
    showForm.value = false
    toast.success('Merma registrada: el inventario ya bajó')
    await loadAll()
  } catch (e) {
    formError.value = getApiErrorMessage(e, 'No se pudo registrar la merma')
  } finally {
    saving.value = false
  }
}

function move(delta: number) { month.value = shiftMonth(month.value, delta) }
watch(month, loadHistory)
onMounted(loadAll)
</script>
