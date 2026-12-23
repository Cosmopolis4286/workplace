<template>
  <div>
    <PageHeader
      title="Caja"
      description="Apertura, arqueo y cierre de caja registradora"
      :icon="BanknotesIcon"
      :breadcrumb="breadcrumbItems"
    />

    <!-- Error banner -->
    <div v-if="error" class="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between">
      <p class="text-red-700 text-sm">{{ error }}</p>
      <button class="text-red-500 hover:text-red-700" @click="error = null">
        <XMarkIcon class="h-4 w-4" />
      </button>
    </div>

    <!-- Loading skeleton -->
    <div v-if="loading && !current" class="card p-8 text-center">
      <div class="skeleton h-8 w-48 mx-auto rounded mb-4" />
      <div class="skeleton h-4 w-64 mx-auto rounded" />
    </div>

    <!-- No session open: prompt to open -->
    <div v-else-if="!isOpen" class="card p-8 max-w-md mx-auto text-center">
      <BanknotesIcon class="h-12 w-12 text-gray-300 mx-auto mb-3" />
      <h2 class="text-lg font-semibold text-gray-900 mb-1">No hay una caja abierta</h2>
      <p class="text-sm text-gray-500 mb-6">Registra el monto inicial en efectivo para comenzar el turno.</p>

      <form class="space-y-4 text-left" @submit.prevent="handleOpen">
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">Monto inicial</label>
          <input
            v-model.number="openForm.openingAmount"
            type="number"
            min="0"
            step="0.01"
            required
            class="input-field"
            placeholder="0.00"
          />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">Bolívares en el cajón (opcional)</label>
          <input v-model.number="openForm.openingAmountVes" type="number" min="0" step="0.01" class="input-field" placeholder="0.00" />
          <p class="text-xs text-gray-400 mt-1">Si cobras en efectivo en Bs, anótalos aquí para cuadrarlos al cerrar.</p>
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">Notas (opcional)</label>
          <input v-model="openForm.notes" type="text" class="input-field" placeholder="Ej. Cambio inicial del turno" />
        </div>
        <button type="submit" class="btn-primary w-full" :disabled="loadingAction">
          {{ loadingAction ? 'Abriendo...' : 'Abrir caja' }}
        </button>
      </form>
    </div>

    <!-- Session open: live panel -->
    <div v-else class="space-y-6">
      <div class="flex items-center justify-between">
        <div>
          <span class="badge" :class="CASH_STATUS_CLASSES.OPEN">Caja abierta</span>
          <p class="text-sm text-gray-500 mt-1">
            Abierta por {{ current!.openedBy }} · {{ formatDateTime(current!.openedAt) }}
          </p>
        </div>
        <div class="flex gap-2">
          <button class="btn-secondary text-sm" @click="showMovementModal = true">Registrar movimiento</button>
          <button class="btn-primary text-sm" @click="showCloseModal = true">Cerrar caja</button>
        </div>
      </div>

      <!-- Live summary cards -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div class="card p-5">
          <p class="text-sm text-gray-500">Monto inicial</p>
          <p class="text-2xl font-bold text-gray-900 mt-1">{{ formatCurrency(current!.openingAmount) }}</p>
        </div>
        <div class="card p-5">
          <p class="text-sm text-gray-500">Ventas en efectivo</p>
          <p class="text-2xl font-bold text-green-600 mt-1">{{ formatCurrency(current!.cashSalesTotal) }}</p>
          <p class="text-xs text-gray-400 mt-1">{{ current!.cashSalesCount }} venta(s)<template v-if="current!.counterSalesCash?.count"> · {{ current!.counterSalesCash.count }} de mostrador ({{ formatCurrency(current!.counterSalesCash.total) }})</template></p>
        </div>
        <div class="card p-5">
          <p class="text-sm text-gray-500">Movimientos</p>
          <p class="text-lg font-semibold text-gray-900 mt-1">
            <span class="text-green-600">+{{ formatCurrency(current!.manualIncome) }}</span>
            <span class="text-gray-300 mx-1">/</span>
            <span class="text-red-600">-{{ formatCurrency(current!.manualWithdrawals) }}</span>
          </p>
        </div>
        <div class="card p-5 border-2 border-indigo-200 bg-indigo-50/50">
          <p class="text-sm text-indigo-700">Esperado en caja</p>
          <p class="text-2xl font-bold text-indigo-700 mt-1">{{ formatCurrency(current!.expectedAmount ?? 0) }}</p>
        </div>
      </div>

      <div v-if="current!.otherSales?.length" class="card p-4">
        <p class="text-sm font-semibold text-gray-700 mb-2">Otros medios de pago en el turno <span class="font-normal text-gray-400">(no suman al efectivo)</span></p>
        <div class="flex flex-wrap gap-x-6 gap-y-1 text-sm text-gray-600">
          <span v-for="o in current!.otherSales" :key="o.method">
            {{ PAYMENT_LABELS[o.method] ?? o.method }}: <strong>{{ formatCurrency(o.total) }}</strong> ({{ o.count }})
          </span>
        </div>
      </div>

      <p v-if="current!.counterSalesVes?.count" class="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
        También hay {{ current!.counterSalesVes.count }} venta(s) de mostrador en bolívares por <strong>{{ formatBs(current!.counterSalesVes.total) }}</strong>.
        No suman al efectivo en dólares: al cerrar cuenta los bolívares aparte (esperado en efectivo: <strong>{{ formatBs(current!.expectedAmountVes ?? 0) }}</strong>).
      </p>

      <!-- Movements list -->
      <div class="card">
        <div class="p-4 border-b border-gray-100">
          <h3 class="text-sm font-semibold text-gray-700">Movimientos del turno</h3>
        </div>
        <div v-if="!current!.movements?.length" class="p-8 text-center text-sm text-gray-400">
          Sin movimientos registrados todavía.
        </div>
        <div v-else class="divide-y divide-gray-100">
          <div
            v-for="m in current!.movements"
            :key="m.id"
            class="p-4 flex items-center justify-between"
          >
            <div>
              <p class="text-sm font-medium text-gray-900">{{ m.reason }}</p>
              <p class="text-xs text-gray-400">{{ formatDateTime(m.createdAt) }}</p>
            </div>
            <p class="font-semibold" :class="m.type === 'INCOME' ? 'text-green-600' : 'text-red-600'">
              {{ m.type === 'INCOME' ? '+' : '-' }}{{ formatMovement(m) }}
            </p>
          </div>
        </div>
      </div>
    </div>

    <!-- Chart: esperado vs contado -->
    <div v-if="closedSessions.length > 0" class="card mt-6 p-4 sm:p-6">
      <h3 class="text-sm font-semibold text-gray-700 mb-4">Esperado vs. contado (últimos cierres)</h3>
      <div class="h-64">
        <BarChart fill :data="closingsChartData" />
      </div>
    </div>

    <!-- History -->
    <div class="card mt-6">
      <div class="p-4 border-b border-gray-100 flex items-center justify-between">
        <h3 class="text-sm font-semibold text-gray-700">Historial de cierres</h3>
      </div>
      <div v-if="loadingHistory" class="p-4 space-y-3">
        <div v-for="i in 3" :key="i" class="skeleton h-12 rounded" />
      </div>
      <div v-else-if="closedSessions.length === 0" class="p-8 text-center text-sm text-gray-400">
        Aún no hay cierres registrados.
      </div>
      <div v-else class="divide-y divide-gray-100">
        <button
          v-for="s in closedSessions"
          :key="s.id"
          type="button"
          class="w-full text-left p-4 flex items-center justify-between hover:bg-gray-50 transition-colors"
          @click="openDetail(s.id)"
        >
          <div>
            <p class="text-sm font-medium text-gray-900">
              {{ formatDateTime(s.openedAt) }} → {{ formatDateTime(s.closedAt!) }}
            </p>
            <p class="text-xs text-gray-400">Abrió {{ s.openedBy }}<template v-if="s.closedBy"> · Cerró {{ s.closedBy }}</template></p>
          </div>
          <div class="text-right">
            <p class="text-sm text-gray-600">
              Esperado {{ formatCurrency(s.expectedAmount ?? 0) }} · Contado {{ formatCurrency(s.countedAmount ?? 0) }}
            </p>
            <p
              class="text-sm font-semibold"
              :class="(s.difference ?? 0) === 0 ? 'text-gray-500' : (s.difference ?? 0) > 0 ? 'text-green-600' : 'text-red-600'"
            >
              {{ (s.difference ?? 0) === 0 ? 'Cuadrada' : (s.difference ?? 0) > 0 ? `Sobrante ${formatCurrency(s.difference!)}` : `Faltante ${formatCurrency(Math.abs(s.difference!))}` }}
            </p>
            <p v-if="s.differenceVes != null && Number(s.differenceVes) !== 0" class="text-xs font-medium" :class="Number(s.differenceVes) > 0 ? 'text-green-600' : 'text-red-600'">
              Bs: {{ Number(s.differenceVes) > 0 ? 'sobrante' : 'faltante' }} {{ formatBs(Math.abs(Number(s.differenceVes))) }}
            </p>
          </div>
        </button>
      </div>
    </div>

    <!-- Detalle de un cierre -->
    <TransitionRoot appear :show="!!detail" as="template">
      <Dialog as="div" class="relative z-50" @close="detail = null">
        <div class="fixed inset-0 bg-black/25" />
        <div class="fixed inset-0 flex items-center justify-center p-4">
          <DialogPanel v-if="detail" class="bg-white rounded-2xl p-6 max-w-md w-full shadow-xl max-h-[90vh] overflow-y-auto">
            <DialogTitle class="text-lg font-semibold text-gray-900 mb-1">Detalle del cierre</DialogTitle>
            <p class="text-xs text-gray-400 mb-4">{{ formatDateTime(detail.openedAt) }} → {{ detail.closedAt ? formatDateTime(detail.closedAt) : '—' }}</p>
            <dl class="text-sm space-y-1 mb-4">
              <div class="flex justify-between"><dt class="text-gray-500">Monto inicial</dt><dd>{{ formatCurrency(detail.openingAmount) }}</dd></div>
              <div class="flex justify-between"><dt class="text-gray-500">Esperado</dt><dd>{{ formatCurrency(detail.expectedAmount ?? 0) }}</dd></div>
              <div class="flex justify-between"><dt class="text-gray-500">Contado</dt><dd>{{ formatCurrency(detail.countedAmount ?? 0) }}</dd></div>
              <div class="flex justify-between font-semibold"><dt>Diferencia</dt><dd :class="(detail.difference ?? 0) === 0 ? 'text-gray-600' : (detail.difference ?? 0) > 0 ? 'text-green-600' : 'text-red-600'">{{ formatCurrency(detail.difference ?? 0) }}</dd></div>
              <template v-if="detail.countedAmountVes != null">
                <div class="flex justify-between pt-2"><dt class="text-gray-500">Bs esperados</dt><dd>{{ formatBs(Number(detail.expectedAmountVes ?? 0)) }}</dd></div>
                <div class="flex justify-between"><dt class="text-gray-500">Bs contados</dt><dd>{{ formatBs(Number(detail.countedAmountVes)) }}</dd></div>
                <div class="flex justify-between font-semibold"><dt>Diferencia Bs</dt><dd :class="Number(detail.differenceVes ?? 0) === 0 ? 'text-gray-600' : Number(detail.differenceVes) > 0 ? 'text-green-600' : 'text-red-600'">{{ formatBs(Number(detail.differenceVes ?? 0)) }}</dd></div>
              </template>
              <div v-if="detail.closingNotes" class="pt-2 text-gray-600"><span class="text-gray-500">Notas:</span> {{ detail.closingNotes }}</div>
            </dl>
            <h4 class="text-sm font-semibold text-gray-700 mb-2">Movimientos</h4>
            <p v-if="!detail.movements?.length" class="text-sm text-gray-400">Sin movimientos.</p>
            <ul v-else class="divide-y divide-gray-100 text-sm">
              <li v-for="m in detail.movements" :key="m.id" class="py-2 flex justify-between gap-3">
                <span class="text-gray-700">{{ m.reason }} <span class="text-xs text-gray-400">{{ formatDateTime(m.createdAt) }}</span></span>
                <span :class="m.type === 'INCOME' ? 'text-green-600' : 'text-red-600'">{{ m.type === 'INCOME' ? '+' : '-' }}{{ formatMovement(m) }}</span>
              </li>
            </ul>
            <div class="flex justify-end mt-5"><button class="btn-secondary" @click="detail = null">Cerrar</button></div>
          </DialogPanel>
        </div>
      </Dialog>
    </TransitionRoot>

    <!-- Movement modal -->
    <TransitionRoot appear :show="showMovementModal" as="template">
      <Dialog as="div" class="relative z-50" @close="showMovementModal = false">
        <div class="fixed inset-0 bg-black/25" />
        <div class="fixed inset-0 flex items-center justify-center p-4">
          <DialogPanel class="bg-white rounded-2xl p-6 max-w-sm w-full shadow-xl">
            <DialogTitle class="text-lg font-semibold text-gray-900 mb-4">Registrar movimiento</DialogTitle>
            <form class="space-y-4" @submit.prevent="handleAddMovement">
              <div class="flex gap-2">
                <button
                  type="button"
                  class="flex-1 py-2 rounded-lg text-sm font-medium border"
                  :class="movementForm.type === 'INCOME' ? 'bg-green-50 border-green-300 text-green-700' : 'border-gray-200 text-gray-500'"
                  @click="movementForm.type = 'INCOME'"
                >
                  Ingreso
                </button>
                <button
                  type="button"
                  class="flex-1 py-2 rounded-lg text-sm font-medium border"
                  :class="movementForm.type === 'WITHDRAWAL' ? 'bg-red-50 border-red-300 text-red-700' : 'border-gray-200 text-gray-500'"
                  @click="movementForm.type = 'WITHDRAWAL'"
                >
                  Retiro
                </button>
              </div>
              <div>
                <label class="block text-sm font-medium text-gray-700 mb-1">Monto</label>
                <input v-model.number="movementForm.amount" type="number" min="0.01" step="0.01" required class="input-field" />
              </div>
              <div>
                <label class="block text-sm font-medium text-gray-700 mb-1">Moneda del efectivo</label>
                <div class="flex gap-2">
                  <button
                    v-for="c in (['USD', 'VES'] as const)"
                    :key="c"
                    type="button"
                    class="flex-1 py-2 text-sm font-medium rounded-xl border-2"
                    :class="movementForm.currency === c ? 'bg-indigo-50 border-indigo-300 text-indigo-700' : 'border-gray-200 text-gray-500'"
                    @click="movementForm.currency = c"
                  >{{ c === 'USD' ? 'Dólares' : 'Bolívares' }}</button>
                </div>
              </div>
              <div>
                <label class="block text-sm font-medium text-gray-700 mb-1">Motivo</label>
                <input v-model="movementForm.reason" type="text" required class="input-field" placeholder="Ej. Compra de hielo" />
              </div>
              <div class="flex justify-end gap-3 pt-2">
                <button type="button" class="btn-secondary" @click="showMovementModal = false">Cancelar</button>
                <button type="submit" class="btn-primary" :disabled="loadingAction">
                  {{ loadingAction ? 'Guardando...' : 'Registrar' }}
                </button>
              </div>
            </form>
          </DialogPanel>
        </div>
      </Dialog>
    </TransitionRoot>

    <!-- Close modal -->
    <TransitionRoot appear :show="showCloseModal" as="template">
      <Dialog as="div" class="relative z-50" @close="showCloseModal = false">
        <div class="fixed inset-0 bg-black/25" />
        <div class="fixed inset-0 flex items-center justify-center p-4">
          <DialogPanel class="bg-white rounded-2xl p-6 max-w-sm w-full shadow-xl">
            <DialogTitle class="text-lg font-semibold text-gray-900 mb-2">Cerrar caja</DialogTitle>
            <p class="text-sm text-gray-500 mb-4">
              Esperado en caja: <strong>{{ formatCurrency(current?.expectedAmount ?? 0) }}</strong>
              <template v-if="hasVes"> · <strong>{{ formatBs(current?.expectedAmountVes ?? 0) }}</strong> en efectivo</template>
            </p>
            <form class="space-y-4" @submit.prevent="handleClose">
              <div>
                <label class="block text-sm font-medium text-gray-700 mb-1">Monto contado (arqueo físico)</label>
                <input v-model.number="closeForm.countedAmount" type="number" min="0" step="0.01" required class="input-field" />
              </div>
              <p v-if="closeForm.countedAmount !== null" class="text-sm font-medium" :class="closeDifferenceClass">
                {{ closeDifferenceLabel }}
              </p>
              <div>
                <label class="block text-sm font-medium text-gray-700 mb-1">Bolívares contados <span class="text-gray-400 font-normal">(opcional)</span></label>
                <input v-model.number="closeForm.countedAmountVes" type="number" min="0" step="0.01" class="input-field" placeholder="Déjalo vacío si no manejas Bs" />
              </div>
              <p v-if="closeDifferenceVes !== null" class="text-sm font-medium" :class="closeDifferenceVes === 0 ? 'text-gray-500' : closeDifferenceVes > 0 ? 'text-green-600' : 'text-red-600'">
                {{ vesDifferenceLabel(closeDifferenceVes) }}
              </p>
              <div>
                <label class="block text-sm font-medium text-gray-700 mb-1">Notas (opcional)</label>
                <input v-model="closeForm.closingNotes" type="text" class="input-field" placeholder="Ej. Faltante justificado por..." />
              </div>
              <div class="flex justify-end gap-3 pt-2">
                <button type="button" class="btn-secondary" @click="showCloseModal = false">Cancelar</button>
                <button type="submit" class="btn-primary" :disabled="loadingAction">
                  {{ loadingAction ? 'Cerrando...' : 'Confirmar cierre' }}
                </button>
              </div>
            </form>
          </DialogPanel>
        </div>
      </Dialog>
    </TransitionRoot>
  </div>
</template>

<script setup lang="ts">
import { formatBs, vesDifference, vesDifferenceLabel } from '~/utils/cashVes'
definePageMeta({ middleware: 'auth' })

import { ref, computed, onMounted } from 'vue'
import { BanknotesIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import { Dialog, DialogPanel, DialogTitle, TransitionRoot } from '@headlessui/vue'
import PageHeader from '~/components/ui/PageHeader.vue'
import BarChart from '~/components/charts/BarChart.vue'
import {
  useCash,
  CASH_STATUS_CLASSES,
  type CashMovementType,
  type CashSession,
} from '~/composables/commerce/useCash'
import { useConfirm } from '~/composables/ui/useConfirm'
import { useDateFormat } from '~/composables/core/useDateFormat'

const {
  current, sessions, loading, loadingAction, error,
  isOpen, formatCurrency,
  loadCurrent, openSession, closeSession, addMovement, loadSessions, loadSession,
} = useCash()

const { confirm } = useConfirm()

const PAYMENT_LABELS: Record<string, string> = {
  CARD: 'Tarjeta', TRANSFER: 'Transferencia', PAGO_MOVIL: 'Pago Móvil', ZELLE: 'Zelle', OTHER: 'Otro', ONLINE: 'En línea', CASHEA: 'Cashea', KRECE: 'Krece',
}

const detail = ref<CashSession | null>(null)
async function openDetail(id: string) {
  detail.value = await loadSession(id)
}

const { formatDateTimeShort } = useDateFormat()

const breadcrumbItems = [
  { label: 'Dashboard', to: '/dashboard' },
  { label: 'Caja' },
]

const loadingHistory = ref(false)
const closedSessions = computed(() => sessions.value.filter(s => s.status === 'CLOSED'))

// Últimos 8 cierres (orden cronológico) comparando lo esperado vs lo contado en caja.
const closingsChartData = computed(() => {
  const recent = [...closedSessions.value].slice(0, 8).reverse()
  return {
    labels: recent.map(s => formatDateTimeShort(s.closedAt!)),
    datasets: [
      { label: 'Esperado', data: recent.map(s => s.expectedAmount ?? 0), backgroundColor: '#93c5fd' },
      { label: 'Contado', data: recent.map(s => s.countedAmount ?? 0), backgroundColor: '#4ade80' },
    ],
  }
})

// ── Open form ──────────────────────────────────────────────────────────────
const openForm = ref<{ openingAmount: number | null; openingAmountVes: number | null; notes: string }>({ openingAmount: null, openingAmountVes: null, notes: '' })

async function handleOpen() {
  if (openForm.value.openingAmount === null) return
  const ok = await openSession({
    openingAmount: openForm.value.openingAmount,
    openingAmountVes: openForm.value.openingAmountVes ?? undefined,
    notes: openForm.value.notes || undefined,
  })
  if (ok) openForm.value = { openingAmount: null, openingAmountVes: null, notes: '' }
}

// ── Movement modal ─────────────────────────────────────────────────────────
const showMovementModal = ref(false)
const movementForm = ref<{ type: CashMovementType; amount: number | null; currency: 'USD' | 'VES'; reason: string }>({
  type: 'WITHDRAWAL', amount: null, currency: 'USD', reason: '',
})

// Los movimientos viejos no traen moneda: eran en dólares.
const formatMovement = (m: { amount: number | string; currency?: string }) =>
  m.currency === 'VES' ? formatBs(Number(m.amount)) : formatCurrency(Number(m.amount))

async function handleAddMovement() {
  if (!movementForm.value.amount) return
  if (movementForm.value.type === 'WITHDRAWAL') {
    const go = await confirm({
      title: 'Registrar retiro de caja',
      message: `Se retirarán ${movementForm.value.currency === 'VES' ? formatBs(movementForm.value.amount) : formatCurrency(movementForm.value.amount)} del efectivo en caja por: "${movementForm.value.reason}". El movimiento no se puede deshacer.`,
      confirmText: 'Registrar retiro',
      variant: 'warning',
    })
    if (!go) return
  }
  const ok = await addMovement({
    type: movementForm.value.type,
    amount: movementForm.value.amount,
    currency: movementForm.value.currency,
    reason: movementForm.value.reason,
  })
  if (ok) {
    showMovementModal.value = false
    movementForm.value = { type: 'WITHDRAWAL', amount: null, currency: 'USD', reason: '' }
  }
}

// ── Close modal ─────────────────────────────────────────────────────────────
const showCloseModal = ref(false)
const closeForm = ref<{ countedAmount: number | null; countedAmountVes: number | null; closingNotes: string }>({ countedAmount: null, countedAmountVes: null, closingNotes: '' })

// Hay bolívares en juego si se abrió con Bs o hubo ventas en efectivo en Bs.
const hasVes = computed(() => (current.value?.expectedAmountVes ?? 0) > 0)

// El campo vacío llega como '' con v-model.number: eso es «no contó».
const countedVes = computed(() => (typeof closeForm.value.countedAmountVes === 'number' ? closeForm.value.countedAmountVes : null))
const closeDifferenceVes = computed(() => vesDifference(countedVes.value, current.value?.expectedAmountVes ?? 0))

const closeDifference = computed(() => {
  if (closeForm.value.countedAmount === null || !current.value) return null
  return closeForm.value.countedAmount - (current.value.expectedAmount ?? 0)
})

const closeDifferenceLabel = computed(() => {
  const diff = closeDifference.value
  if (diff === null) return ''
  if (diff === 0) return 'La caja cuadra exactamente.'
  if (diff > 0) return `Sobrante de ${formatCurrency(diff)}`
  return `Faltante de ${formatCurrency(Math.abs(diff))}`
})

const closeDifferenceClass = computed(() => {
  const diff = closeDifference.value
  if (diff === null || diff === 0) return 'text-gray-500'
  return diff > 0 ? 'text-green-600' : 'text-red-600'
})

async function handleClose() {
  if (closeForm.value.countedAmount === null) return
  const diff = closeDifference.value ?? 0
  const go = await confirm({
    title: 'Cerrar caja',
    message: `${closeDifferenceLabel.value || 'La caja cuadra.'} Esperado ${formatCurrency(current.value?.expectedAmount ?? 0)} · Contado ${formatCurrency(closeForm.value.countedAmount)}.${closeDifferenceVes.value !== null ? ` ${vesDifferenceLabel(closeDifferenceVes.value)}` : ''} Una vez cerrada no se puede reabrir ni modificar el arqueo.`,
    confirmText: 'Cerrar caja',
    variant: diff === 0 && !closeDifferenceVes.value ? 'primary' : 'danger',
  })
  if (!go) return
  const closed = await closeSession({
    countedAmount: closeForm.value.countedAmount,
    countedAmountVes: countedVes.value ?? undefined,
    closingNotes: closeForm.value.closingNotes || undefined,
  })
  if (closed) {
    showCloseModal.value = false
    closeForm.value = { countedAmount: null, countedAmountVes: null, closingNotes: '' }
    await loadHistory()
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────
function formatDateTime(dateStr: string) {
  return formatDateTimeShort(dateStr)
}

async function loadHistory() {
  loadingHistory.value = true
  await loadSessions({ status: 'CLOSED', limit: 10 })
  loadingHistory.value = false
}

// ── Init ──────────────────────────────────────────────────────────────────
onMounted(async () => {
  await Promise.all([loadCurrent(), loadHistory()])
})
</script>

<style scoped>
.badge {
  @apply inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium;
}
.skeleton {
  @apply bg-gray-200 animate-pulse;
}
</style>
