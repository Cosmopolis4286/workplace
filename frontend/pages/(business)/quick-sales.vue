<template>
  <div class="p-6 max-w-3xl mx-auto space-y-6">
    <PageHeader
      title="Ventas del día"
      description="Anota lo que vendes en el local. Si se va la señal o la luz, la venta queda guardada en este teléfono y se envía sola cuando vuelva la conexión."
      :icon="BanknotesIcon"
      :breadcrumb="[{ label: 'Mi negocio' }]"
    />

    <!-- Nueva venta -->
    <form class="bg-white rounded-2xl border border-gray-200 p-5 space-y-4" @submit.prevent="submit">
      <h3 class="text-sm font-bold text-gray-900">Nueva venta</h3>

      <div v-for="(line, i) in lines" :key="i" class="grid grid-cols-12 gap-2 items-end">
        <label class="col-span-12 sm:col-span-6 text-xs font-semibold text-gray-600">
          <span class="block mb-1">{{ i === 0 ? 'Qué vendiste' : `Artículo ${i + 1}` }}</span>
          <input
            v-model="line.name"
            class="input-field"
            maxlength="80"
            placeholder="Ej. Harina 1 kg"
            list="quick-sales-products"
            :required="i === 0"
            @input="onNameInput(line)"
          >
          <span v-if="line.productId" class="block mt-1 font-normal text-green-700">Del catálogo · {{ stockHint(line.productId) }}</span>
        </label>
        <label class="col-span-5 sm:col-span-2 text-xs font-semibold text-gray-600">
          <span class="block mb-1">Cantidad</span>
          <input v-model="line.quantity" class="input-field" inputmode="decimal" placeholder="1">
        </label>
        <label class="col-span-5 sm:col-span-3 text-xs font-semibold text-gray-600">
          <span class="block mb-1">Precio c/u</span>
          <input v-model="line.unitPrice" class="input-field" inputmode="decimal" placeholder="0.00">
        </label>
        <button
          v-if="lines.length > 1"
          type="button"
          class="col-span-2 sm:col-span-1 pb-2 text-sm font-semibold text-red-600 hover:underline"
          :aria-label="`Quitar artículo ${i + 1}`"
          @click="lines.splice(i, 1)"
        >
          Quitar
        </button>
      </div>
      <datalist id="quick-sales-products">
        <option v-for="p in products" :key="p.id" :value="p.name" />
      </datalist>
      <button v-if="lines.length < 30" type="button" class="text-sm font-semibold text-primary-700 hover:underline" @click="addLine">
        + Agregar otro artículo
      </button>

      <div class="grid grid-cols-2 gap-3">
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Moneda</span>
          <select v-model="currency" class="input-field">
            <option value="USD">Dólares ($)</option>
            <option value="VES">Bolívares (Bs)</option>
          </select>
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Cómo pagó</span>
          <select v-model="paymentMethod" class="input-field">
            <option v-for="o in PAYMENT_OPTIONS" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </label>
      </div>
      <input v-model="note" class="input-field" maxlength="200" placeholder="Nota (opcional)">

      <div class="flex items-center justify-between gap-3">
        <p class="text-lg font-black text-gray-900">Total: {{ formatSaleMoney(total, currency) }}</p>
        <button class="btn-primary !py-2 !px-6" :disabled="saving || !canSubmit">
          {{ saving ? 'Guardando…' : 'Registrar venta' }}
        </button>
      </div>
      <p v-if="formError" class="text-sm text-red-600">{{ formError }}</p>
    </form>

    <!-- Sin enviar -->
    <section v-if="pending.length" class="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-2">
      <h3 class="text-sm font-bold text-amber-900">
        {{ pending.length }} {{ pending.length === 1 ? 'venta' : 'ventas' }} sin enviar
      </h3>
      <p class="text-xs text-amber-800">Están guardadas en este teléfono. No cierres sesión hasta que se envíen.</p>
      <ul class="divide-y divide-amber-100">
        <li v-for="p in pending" :key="p.clientId" class="py-2 flex items-center justify-between text-sm">
          <span class="text-amber-900">{{ timeOf(p.soldAt) }} · {{ paymentLabel(p.paymentMethod) }}</span>
          <span class="font-bold text-amber-900">{{ formatSaleMoney(p.total, p.currency) }}</span>
        </li>
      </ul>
    </section>

    <!-- Rechazadas por el servidor -->
    <section v-if="rejected.length" class="rounded-2xl border border-red-200 bg-red-50 p-4 space-y-2">
      <h3 class="text-sm font-bold text-red-900">
        {{ rejected.length }} {{ rejected.length === 1 ? 'venta no se pudo registrar' : 'ventas no se pudieron registrar' }}
      </h3>
      <p class="text-xs text-red-800">El servidor las rechazó al enviarlas. No se perdieron: reintenta o descártalas.</p>
      <ul class="divide-y divide-red-100">
        <li v-for="r in rejected" :key="r.id" class="py-2 space-y-1">
          <div class="flex items-center justify-between text-sm">
            <span class="text-red-900">{{ dateTimeOf(r.soldAt) }} · {{ paymentLabel(r.paymentMethod) }}</span>
            <span class="font-bold text-red-900">{{ formatSaleMoney(r.total, r.currency) }}</span>
          </div>
          <p class="text-xs text-red-700">{{ r.reason }}</p>
          <div class="flex gap-4 text-xs font-semibold">
            <button type="button" class="text-primary-700 hover:underline disabled:opacity-50" :disabled="retrying === r.id" @click="retryRejected(r.id)">
              {{ retrying === r.id ? 'Enviando…' : 'Reintentar' }}
            </button>
            <button type="button" class="text-red-700 hover:underline" @click="discardRejected(r)">Descartar</button>
          </div>
        </li>
      </ul>
    </section>

    <!-- Día -->
    <section class="bg-white rounded-2xl border border-gray-200 p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h3 class="text-sm font-bold text-gray-900">Ventas registradas</h3>
        <input v-model="day" type="date" class="input-field !py-1.5 !w-auto" :max="todayLocal" aria-label="Día" @change="load">
      </div>

      <p v-if="error" class="text-sm text-red-600">{{ error }}</p>
      <p v-else-if="loading && !data" class="text-sm text-gray-400">Cargando…</p>
      <p v-else-if="data && !data.sales.length" class="text-sm text-gray-500">No hay ventas registradas en este día.</p>

      <div v-if="data && data.totals.length" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div v-for="t in data.totals" :key="t.currency" class="rounded-xl bg-gray-50 p-3">
          <p class="text-xs font-semibold text-gray-500">{{ t.count }} {{ t.count === 1 ? 'venta' : 'ventas' }} en {{ t.currency === 'VES' ? 'bolívares' : 'dólares' }}</p>
          <p class="text-2xl font-black text-gray-900">{{ formatSaleMoney(t.total, t.currency) }}</p>
          <p class="text-xs text-gray-500">
            <span v-for="(amount, method) in t.byMethod" :key="method" class="mr-2">{{ paymentLabel(String(method)) }} {{ formatSaleMoney(amount, t.currency) }}</span>
          </p>
        </div>
      </div>

      <ul v-if="data?.sales.length" class="divide-y divide-gray-100">
        <li v-for="s in data.sales" :key="s.id" class="py-2.5 flex items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="text-sm font-semibold text-gray-900 truncate">{{ summaryOf(s.items) }}</p>
            <p class="text-xs text-gray-500">{{ timeOf(s.soldAt) }} · {{ paymentLabel(s.paymentMethod) }}<template v-if="s.note"> · {{ s.note }}</template></p>
          </div>
          <p class="text-sm font-bold text-gray-900 whitespace-nowrap">{{ formatSaleMoney(s.total, s.currency) }}</p>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { computed, onMounted, reactive, ref, watch } from 'vue'
import { BanknotesIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import { OfflineQueuedError, useApi } from '~/composables/core/useApi'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { useAuth } from '~/composables/auth/useAuth'
import { useOfflineStatus } from '~/composables/core/useOfflineStatus'
import { useToast } from '~/composables/ui/useToast'
import { useConfirm } from '~/composables/ui/useConfirm'
import { loadOutbox, loadRejected, removeRejected } from '~/utils/offlineCache'
import {
  PAYMENT_OPTIONS,
  formatSaleMoney,
  newClientId,
  parseDecimal,
  paymentLabel,
  pendingSales,
  rejectedSales,
  type RejectedSale,
  saleTotal,
  type SaleCurrency,
  type SaleLine,
  type SalePayment,
} from '~/utils/counterSale'

interface SaleRow {
  id: string
  soldAt: string
  items: SaleLine[]
  total: number
  currency: string
  paymentMethod: string
  note: string | null
}
interface DayData {
  day: string
  sales: SaleRow[]
  totals: { currency: string; count: number; total: number; byMethod: Record<string, number> }[]
}

const api = useApi()
const toast = useToast()
const { user } = useAuth()
const { pendingCount } = useOfflineStatus()
const { confirm } = useConfirm()

interface CatalogProduct { id: string; name: string; price: number | string; stock: number; stockFraction?: number | string; unit?: string }
// Productos para ligar la venta al inventario. Sin permiso de inventario o sin
// señal ni copia, la lista queda vacía y la venta se anota como siempre (a mano).
const products = ref<CatalogProduct[]>([])
const productByName = computed(() => new Map(products.value.map(p => [p.name.trim().toLowerCase(), p])))

const newLine = () => reactive({ name: '', quantity: '1', unitPrice: '', productId: '' })

function onNameInput(line: { name: string; unitPrice: string; productId: string }) {
  const product = productByName.value.get(line.name.trim().toLowerCase())
  line.productId = product?.id ?? ''
  if (product && !line.unitPrice.trim() && currency.value === 'USD') line.unitPrice = String(Number(product.price))
}

function stockHint(productId: string): string {
  const p = products.value.find(x => x.id === productId)
  if (!p) return ''
  const left = Math.max(0, p.stock - Number(p.stockFraction ?? 0))
  return `quedan ${Number.isInteger(left) ? left : left.toFixed(2)} ${p.unit ?? 'unidades'}`
}

async function loadProducts() {
  try {
    products.value = (await api.get<CatalogProduct[]>('/menu/products/selector')) ?? []
  } catch {
    products.value = []
  }
}
const lines = ref([newLine()])
const currency = ref<SaleCurrency>('USD')
const paymentMethod = ref<SalePayment>('CASH')
const note = ref('')
const saving = ref(false)
const formError = ref('')

const data = ref<DayData | null>(null)
const loading = ref(false)
const error = ref('')
const day = ref('')
const pending = ref(pendingSales(loadOutbox(), user.value?.id))
const rejected = ref<RejectedSale[]>(rejectedSales(loadRejected(), user.value?.id))
const retrying = ref('')

const todayLocal = new Date().toLocaleDateString('en-CA')

function parsedLines(): SaleLine[] | null {
  const out: SaleLine[] = []
  for (const l of lines.value) {
    if (!l.name.trim() && !l.unitPrice.trim()) continue
    const quantity = parseDecimal(l.quantity)
    const unitPrice = parseDecimal(l.unitPrice)
    if (!l.name.trim() || quantity === null || quantity <= 0 || unitPrice === null) return null
    out.push({ name: l.name.trim(), quantity, unitPrice, ...(l.productId ? { productId: l.productId } : {}) })
  }
  return out.length ? out : null
}

const total = computed(() => {
  const parsed = parsedLines()
  return parsed ? saleTotal(parsed) : 0
})
const canSubmit = computed(() => total.value > 0)

function addLine() {
  lines.value.push(newLine())
}

function reset() {
  lines.value = [newLine()]
  note.value = ''
}

async function submit() {
  formError.value = ''
  const items = parsedLines()
  if (!items || total.value <= 0) {
    formError.value = 'Revisa los artículos: cada uno necesita nombre, cantidad y precio.'
    return
  }
  saving.value = true
  try {
    await api.post(
      '/counter-sales',
      {
        clientId: newClientId(),
        soldAt: new Date().toISOString(),
        items,
        currency: currency.value,
        paymentMethod: paymentMethod.value,
        note: note.value.trim() || undefined,
      },
      { queueIfOffline: `Venta de ${formatSaleMoney(total.value, currency.value)}` },
    )
    toast.success('Venta registrada', formatSaleMoney(total.value, currency.value))
    reset()
    await load()
    // El inventario cambió con la venta: se refresca lo que quedan.
    void loadProducts()
  } catch (err) {
    if (err instanceof OfflineQueuedError) {
      toast.warning('Sin señal: venta guardada en este teléfono', 'Se enviará sola cuando vuelva la conexión.')
      reset()
      refreshPending()
    } else {
      formError.value = getApiErrorMessage(err, 'No se pudo registrar la venta')
    }
  } finally {
    saving.value = false
  }
}

function refreshPending() {
  pending.value = pendingSales(loadOutbox(), user.value?.id)
  rejected.value = rejectedSales(loadRejected(), user.value?.id)
}

const dateTimeOf = (iso: string) =>
  new Date(iso).toLocaleString('es-VE', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

async function retryRejected(id: string) {
  const item = loadRejected().find(i => i.id === id)
  if (!item) return
  retrying.value = id
  try {
    await api.post(item.url, item.body)
    removeRejected(id)
    toast.success('Venta registrada')
    await load()
    void loadProducts()
  } catch (err) {
    if (err instanceof OfflineQueuedError) toast.warning('Sin señal', 'Reintenta cuando vuelva la conexión.')
    else toast.error('Sigue sin poder registrarse', getApiErrorMessage(err, 'El servidor la rechazó'))
  } finally {
    retrying.value = ''
    refreshPending()
  }
}

async function discardRejected(sale: RejectedSale) {
  const ok = await confirm({
    title: 'Descartar venta',
    message: `Se borrará del teléfono la venta de ${formatSaleMoney(sale.total, sale.currency)}. No se registrará.`,
    confirmText: 'Descartar',
    variant: 'danger',
  })
  if (!ok) return
  removeRejected(sale.id)
  refreshPending()
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const query = day.value ? `?day=${day.value}` : ''
    data.value = await api.get<DayData>(`/counter-sales${query}`)
  } catch (err) {
    error.value = getApiErrorMessage(err, 'No se pudieron cargar las ventas')
  } finally {
    loading.value = false
  }
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit' })

function summaryOf(items: SaleLine[]): string {
  if (!Array.isArray(items) || !items.length) return 'Venta'
  const first = items[0]!
  return items.length === 1 ? first.name : `${first.name} y ${items.length - 1} más`
}

// Cuando la cola se vacía (volvió la señal y se enviaron) se refresca todo.
watch(pendingCount, () => {
  refreshPending()
  void load()
  void loadProducts()
})

onMounted(() => {
  void loadProducts()
  refreshPending()
  void load()
})
</script>
