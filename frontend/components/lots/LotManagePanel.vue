<template>
  <article class="card p-4 space-y-3">
    <header class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h3 class="font-semibold text-gray-900 truncate">{{ lot.title }}</h3>
        <p class="text-xs text-gray-500">
          {{ formatKg(lot.reservedKg) }} de {{ formatKg(lot.minKg) }} mínimos · corte {{ shortDate(lot.cutoffAt) }}
        </p>
      </div>
      <span class="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusTone(lot.status)">{{ LOT_STATUS_LABEL[lot.status] }}</span>
    </header>

    <div class="h-2 rounded-full bg-gray-100 overflow-hidden">
      <div class="h-full bg-green-500" :style="{ width: minProgressPct(lot.reservedKg, lot.minKg) + '%' }" />
    </div>

    <p v-if="error" class="p-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{{ error }}</p>

    <div class="flex flex-wrap gap-2">
      <button v-for="a in actions" :key="a" class="text-sm !py-2 !px-3" :class="a === 'cancel' ? 'btn-secondary text-red-700' : 'btn-primary'" :disabled="busy" @click="act(a)">
        {{ ACTION_LABEL[a] }}
      </button>
      <a v-if="lot.status === 'OPEN'" :href="shareHref" target="_blank" rel="noopener" class="btn-secondary text-sm !py-2 !px-3">Compartir por WhatsApp</a>
      <button class="btn-secondary text-sm !py-2 !px-3" @click="toggle">{{ open ? 'Ocultar detalle' : 'Ver pedidos y detalle' }}</button>
    </div>

    <div v-if="open" class="space-y-4 border-t border-gray-100 pt-3">
      <p v-if="loading" class="text-sm text-gray-500">Cargando…</p>
      <template v-else-if="detail">
        <!-- Reprogramar -->
        <form v-if="showReschedule" class="flex flex-wrap items-end gap-2" @submit.prevent="reschedule">
          <label class="text-xs font-semibold text-gray-600">
            <span class="block mb-1">Nueva fecha de entrega</span>
            <input v-model="newDelivery" type="datetime-local" required class="input-field">
          </label>
          <button class="btn-primary text-sm" :disabled="busy">Guardar</button>
          <button type="button" class="btn-secondary text-sm" @click="showReschedule = false">Cancelar</button>
        </form>

        <!-- Cadena de frío -->
        <section v-if="lot.requiresColdChain">
          <h4 class="text-sm font-bold text-gray-900">Cadena de frío (máx. {{ lot.maxTempC }} °C)</h4>
          <ul class="mt-1 space-y-1 text-sm">
            <li v-if="!detail.readings?.length" class="text-gray-500">Sin lecturas todavía.</li>
            <li
              v-for="r in detail.readings" :key="r.id"
              class="flex justify-between rounded-lg px-2 py-1" :class="r.outOfRange ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'"
            >
              <span>{{ STAGE_LABEL[r.stage] }}<span v-if="r.note" class="text-xs"> · {{ r.note }}</span></span>
              <strong>{{ r.tempC }} °C</strong>
            </li>
          </ul>
          <form v-if="canReading" class="mt-2 grid grid-cols-12 gap-2" @submit.prevent="addReading">
            <select v-model="reading.stage" class="input-field col-span-6 sm:col-span-3" aria-label="Etapa">
              <option v-for="(label, key) in STAGE_LABEL" :key="key" :value="key">{{ label }}</option>
            </select>
            <input v-model="reading.temp" required inputmode="decimal" class="input-field col-span-6 sm:col-span-2" placeholder="°C" aria-label="Temperatura">
            <input v-model="reading.note" maxlength="200" class="input-field col-span-8 sm:col-span-5" placeholder="Nota (opcional)" aria-label="Nota">
            <button class="btn-primary text-sm col-span-4 sm:col-span-2" :disabled="busy">Anotar</button>
          </form>
        </section>

        <!-- Pedidos -->
        <section>
          <h4 class="text-sm font-bold text-gray-900">Pedidos ({{ activeOrders.length }})</h4>
          <p v-if="!activeOrders.length" class="text-sm text-gray-500">Nadie ha reservado todavía.</p>
          <ul class="mt-1 space-y-3">
            <li v-for="o in activeOrders" :key="o.id" class="rounded-xl border border-gray-200 p-3 text-sm space-y-2">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <p class="font-medium text-gray-900">
                    {{ o.buyer?.firstName }} {{ o.buyer?.lastName }}
                    <span v-if="o.isGuest" class="ml-1 rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">por enlace</span>
                  </p>
                  <p v-if="o.buyer?.phone" class="text-xs text-gray-500">
                    {{ o.buyer.phone }}
                    <a :href="contactHref(o)" target="_blank" rel="noopener" class="ml-1 font-semibold text-green-700 hover:underline">WhatsApp</a>
                  </p>
                </div>
                <span class="rounded-full px-2 py-0.5 text-xs font-medium" :class="statusTone(o.status)">{{ ORDER_STATUS_LABEL[o.status] }}</span>
              </div>
              <ul class="text-gray-700">
                <li v-for="i in o.items" :key="i.id" class="flex items-center justify-between gap-2">
                  <span>{{ i.name }}</span>
                  <span v-if="adjusting === o.id" class="flex items-center gap-1">
                    <input v-model="adjust[i.productId]" inputmode="decimal" class="input-field !w-20 !py-1" :aria-label="`Kilos finales de ${i.name}`"> kg
                  </span>
                  <span v-else>{{ formatKg(i.finalKg ?? i.requestedKg) }}</span>
                </li>
              </ul>
              <p class="flex justify-between text-xs text-gray-600">
                <span>Total {{ money(o.total, o.items[0]?.currencyCode) }}</span>
                <span v-if="o.depositDue > 0">Adelanto {{ money(o.depositDue, o.items[0]?.currencyCode) }}</span>
              </p>
              <div class="flex flex-wrap gap-2">
                <label v-if="o.depositDue > 0" class="flex items-center gap-1 text-xs">
                  <input type="checkbox" :checked="o.depositConfirmed" :disabled="busy" @change="toggleDeposit(o, ($event.target as HTMLInputElement).checked)"> Adelanto recibido
                </label>
                <template v-if="canAdjust">
                  <button v-if="adjusting !== o.id" class="text-xs font-semibold text-primary-700 hover:underline" @click="startAdjust(o)">Ajustar kilos</button>
                  <template v-else>
                    <button class="text-xs font-semibold text-primary-700 hover:underline" :disabled="busy" @click="saveAdjust(o)">Guardar kilos</button>
                    <button class="text-xs text-gray-500 hover:underline" @click="adjusting = null">Cancelar</button>
                  </template>
                </template>
              </div>
              <ul v-if="o.claims?.length" class="space-y-1">
                <li v-for="c in o.claims" :key="c.id" class="rounded-lg bg-amber-50 p-2 text-xs">
                  <strong>{{ CLAIM_REASON_LABEL[c.reason] }}</strong>: {{ c.description }}
                  <span v-if="c.status !== 'OPEN'" class="block text-gray-600">{{ c.status === 'RESOLVED' ? 'Aceptado' : 'Rechazado' }}: {{ c.resolution }}</span>
                  <span v-else class="mt-1 flex gap-3">
                    <button class="font-semibold text-green-700 hover:underline" @click="resolve(c.id, true)">Aceptar</button>
                    <button class="font-semibold text-red-700 hover:underline" @click="resolve(c.id, false)">Rechazar</button>
                  </span>
                </li>
              </ul>
            </li>
          </ul>
        </section>
      </template>
    </div>
  </article>
</template>

<script setup lang="ts">
import { guestContactText, lotShareText, lotUrl, whatsappTo } from '~/utils/lotShare'
import { computed, reactive, ref } from 'vue'
import { usePreorderLots, type Lot, type LotOrder } from '~/composables/commerce/usePreorderLots'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { useConfirm } from '~/composables/ui/useConfirm'
import { useToast } from '~/composables/ui/useToast'
import {
  CLAIM_REASON_LABEL, formatKg, LOT_STATUS_LABEL, minProgressPct, ORDER_STATUS_LABEL,
  organizerActions, STAGE_LABEL, statusTone, type ColdStage,
} from '~/utils/preorderLots'
import { money } from '~/utils/lotMoney'
import { shortDate } from '~/utils/lotDate'
import { parseNum } from '~/utils/tradeCalc'

const props = defineProps<{ lot: Lot }>()

// Compartir el enlace público del lote y escribirle a quien reservó sin cuenta.
const shareHref = computed(() =>
  whatsappTo('', lotShareText(props.lot, lotUrl(window.location.origin, props.lot.id))),
)
const contactHref = (o: { buyer?: { firstName: string; phone?: string | null } }) =>
  whatsappTo(o.buyer?.phone, guestContactText(o.buyer?.firstName ?? '', props.lot.title))
const emit = defineEmits<{ changed: [] }>()

type Action = 'confirm' | 'depart' | 'arrive' | 'deliver' | 'cancel' | 'reschedule' | 'reading'
const ACTION_LABEL: Record<string, string> = {
  confirm: 'Confirmar lote', depart: 'Salió de viaje', arrive: 'Ya llegó', deliver: 'Marcar entregado',
  cancel: 'Cancelar lote', reschedule: 'Cambiar fecha',
}
const CONFIRM_TEXT: Record<string, string> = {
  confirm: 'Los compradores recibirán un aviso de que el lote sale. Se necesita haber juntado el mínimo de kilos.',
  depart: 'Avisamos a los compradores que el lote va en camino.',
  arrive: 'Avisamos a los compradores que ya pueden retirar. Con cadena de frío necesitas haber anotado la temperatura de llegada.',
  deliver: 'Cierra el lote: lo que no ajustaste se da por entregado tal como se reservó.',
}

const api = usePreorderLots()
const { confirm } = useConfirm()
const toast = useToast()

const open = ref(false)
const loading = ref(false)
const busy = ref(false)
const error = ref<string | null>(null)
const detail = ref<Lot | null>(null)
const showReschedule = ref(false)
const newDelivery = ref('')
const adjusting = ref<string | null>(null)
const adjust = reactive<Record<string, string>>({})
const reading = reactive({ stage: 'TRANSIT' as ColdStage, temp: '', note: '' })

// «reading» no es un botón: es el formulario de temperatura del detalle.
const actions = computed(() => (organizerActions(props.lot.status) as Action[]).filter(a => a !== 'reading'))
const canReading = computed(() => (organizerActions(props.lot.status) as Action[]).includes('reading'))
const canAdjust = computed(() => ['CONFIRMED', 'IN_TRANSIT', 'ARRIVED'].includes(props.lot.status))
const activeOrders = computed<LotOrder[]>(() => (detail.value?.orders ?? []).filter(o => o.status !== 'CANCELLED'))

async function loadDetail() {
  loading.value = true
  try {
    detail.value = await api.getLot(props.lot.id)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo cargar el lote')
  } finally {
    loading.value = false
  }
}

async function toggle() {
  open.value = !open.value
  if (open.value && !detail.value) await loadDetail()
}

/** Corre una acción, muestra el error del servidor y refresca. */
async function run(fn: () => Promise<unknown>, okMessage?: string) {
  busy.value = true
  error.value = null
  try {
    await fn()
    if (okMessage) toast.success(okMessage)
    emit('changed')
    if (open.value) await loadDetail()
    return true
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo completar la acción')
    return false
  } finally {
    busy.value = false
  }
}

async function act(a: Action) {
  if (a === 'reschedule') {
    showReschedule.value = true
    if (!open.value) await toggle()
    return
  }
  if (a === 'cancel') {
    await confirm({
      title: 'Cancelar el lote',
      message: 'Se cancelan todas las reservas y avisamos a los compradores con tu motivo. No se puede deshacer.',
      confirmText: 'Cancelar lote',
      variant: 'danger',
      reason: { label: 'Motivo (lo verán los compradores)', required: true, maxLength: 300 },
      onConfirm: async (reason) => {
        try {
          await api.cancelLot(props.lot.id, reason ?? '')
          emit('changed')
          if (open.value) await loadDetail()
        } catch (e) {
          return getApiErrorMessage(e, 'No se pudo cancelar el lote')
        }
      },
    })
    return
  }
  const ok = await confirm({ title: ACTION_LABEL[a], message: CONFIRM_TEXT[a], confirmText: 'Sí, continuar' })
  if (ok) await run(() => api.runAction(props.lot.id, a as 'confirm' | 'depart' | 'arrive' | 'deliver'))
}

async function reschedule() {
  const ok = await run(() => api.reschedule(props.lot.id, new Date(newDelivery.value).toISOString()), 'Fecha de entrega actualizada')
  if (ok) showReschedule.value = false
}

async function addReading() {
  const tempC = parseNum(reading.temp)
  if (tempC === null) { error.value = 'Escribe la temperatura en grados.'; return }
  const ok = await run(
    () => api.addReading(props.lot.id, { stage: reading.stage, tempC, note: reading.note.trim() || undefined }),
    'Temperatura anotada',
  )
  if (ok) { reading.temp = ''; reading.note = '' }
}

const toggleDeposit = (o: LotOrder, confirmed: boolean) => run(() => api.setDeposit(o.id, confirmed))

function startAdjust(o: LotOrder) {
  for (const k of Object.keys(adjust)) delete adjust[k]
  for (const i of o.items) adjust[i.productId] = String(i.finalKg ?? i.requestedKg)
  adjusting.value = o.id
}

async function saveAdjust(o: LotOrder) {
  const items = o.items.map(i => ({ productId: i.productId, kg: parseNum(adjust[i.productId]) ?? Number.NaN }))
  if (items.some(i => !(i.kg >= 0.1))) { error.value = 'Cada producto necesita al menos 0,1 kg.'; return }
  const ok = await run(() => api.adjustOrder(o.id, items), 'Pedido ajustado: se avisó al comprador')
  if (ok) adjusting.value = null
}

async function resolve(claimId: string, accepted: boolean) {
  await confirm({
    title: accepted ? 'Aceptar el reclamo' : 'Rechazar el reclamo',
    message: 'El comprador verá tu respuesta.',
    confirmText: accepted ? 'Aceptar' : 'Rechazar',
    variant: accepted ? 'primary' : 'danger',
    reason: { label: accepted ? 'Qué vas a hacer (descuento, reposición…)' : 'Por qué lo rechazas', required: true, maxLength: 300 },
    onConfirm: async (resolution) => {
      try {
        await api.resolveClaim(claimId, accepted, resolution ?? '')
        if (open.value) await loadDetail()
      } catch (e) {
        return getApiErrorMessage(e, 'No se pudo responder el reclamo')
      }
    },
  })
}
</script>
