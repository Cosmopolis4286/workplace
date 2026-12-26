<template>
  <div class="card overflow-hidden mb-6">
    <div class="px-5 py-4 border-b border-gray-100 flex items-center justify-between gap-3">
      <div class="flex items-center gap-2">
        <BanknotesIcon class="h-4 w-4 text-green-600" />
        <h2 class="text-sm font-semibold text-gray-900">Rendición de repartidores</h2>
      </div>
      <p class="text-xs text-gray-500">Efectivo que cobraron en la puerta y todavía no te han entregado</p>
    </div>

    <div v-if="loading && !pending.length" class="p-5"><div class="h-16 bg-gray-100 rounded-xl animate-pulse" /></div>

    <div v-else-if="!pending.length" class="p-8 text-center">
      <p class="text-sm text-gray-500 font-medium">Nada por rendir</p>
      <p class="text-xs text-gray-400 mt-1">Cuando un repartidor entregue y cobre, aparecerá aquí.</p>
    </div>

    <div v-else class="divide-y divide-gray-100">
      <div v-for="p in pending" :key="p.driverId" class="p-4 space-y-3">
        <div class="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <p class="text-sm font-semibold text-gray-900">{{ p.driverName }}</p>
            <p class="text-xs text-gray-500">
              {{ p.deliveriesCount }} entrega{{ p.deliveriesCount === 1 ? '' : 's' }} sin rendir
              <template v-if="p.oldestDeliveredAt"> · desde {{ formatDateTimeShort(p.oldestDeliveredAt) }}</template>
            </p>
          </div>
          <div class="text-right">
            <p class="text-xs text-gray-500">{{ Number(p.netExpected) < 0 ? 'Le debes pagar' : 'Debe entregarte en efectivo' }}</p>
            <p class="text-xl font-bold" :class="Number(p.netExpected) < 0 ? 'text-amber-700' : 'text-gray-900'">${{ Math.abs(Number(p.netExpected)).toFixed(2) }}</p>
            <p class="text-[11px] text-gray-400">
              Cobró ${{ Number(p.cashExpected).toFixed(2) }} − su envío ${{ Number(p.driverEarnings).toFixed(2) }} ({{ p.feeSharePercent }} %)
            </p>
          </div>
        </div>

        <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
          <span>Efectivo: {{ p.cashCount }}</span>
          <span>Transferencia: {{ p.transferCount }}<template v-if="p.transferCount"> (${{ Number(p.transferTotal).toFixed(2) }}, no pasa por sus manos)</template></span>
          <span>Ya pagado: {{ p.prepaidCount }}</span>
          <span v-if="p.undeclaredCount" class="text-amber-700">{{ p.undeclaredCount }} cerrada(s) por ti sin cobro declarado</span>
          <span v-if="p.mismatchCount" class="text-amber-700">{{ p.mismatchCount }} con monto distinto al total</span>
        </div>

        <details class="text-xs">
          <summary class="cursor-pointer text-gray-500 hover:text-gray-700">Ver las entregas</summary>
          <ul class="mt-2 space-y-1">
            <li v-for="d in p.deliveries" :key="d.id" class="flex justify-between gap-2" :class="d.mismatch ? 'text-amber-700' : 'text-gray-600'">
              <span>#{{ d.orderNumber }} · {{ d.collectedMethod ? METHOD[d.collectedMethod] : 'Sin cobro declarado' }}</span>
              <span>
                <template v-if="d.collectedMethod === 'CASH' || d.collectedMethod === 'TRANSFER'">${{ Number(d.amountCollected ?? 0).toFixed(2) }}</template>
                <template v-if="d.mismatch && d.collectedMethod"> (total ${{ Number(d.total).toFixed(2) }})</template>
              </span>
            </li>
          </ul>
        </details>

        <div v-if="openId === p.driverId" class="rounded-lg bg-gray-50 p-3 space-y-2">
          <label class="block text-xs text-gray-600">
            {{ Number(current?.netExpected ?? 0) < 0 ? 'Monto que le pagaste' : 'Efectivo que recibiste' }}
            <input v-model.number="received" type="number" min="0" step="0.01" inputmode="decimal" class="input-field mt-1 w-full" :disabled="saving" />
          </label>
          <p v-if="diff !== 0" class="text-xs font-medium" :class="diff < 0 ? 'text-red-600' : 'text-amber-700'">{{ differenceLabel(diff) }} — explica el motivo</p>
          <label v-if="diff !== 0" class="block text-xs text-gray-600">
            Motivo de la diferencia
            <input v-model="note" type="text" maxlength="500" class="input-field mt-1 w-full" :disabled="saving" />
          </label>
          <p v-if="error" class="text-xs text-red-600">{{ error }}</p>
          <div class="flex gap-2 justify-end">
            <button class="btn-secondary text-xs px-3 py-1.5" :disabled="saving" @click="close">Cancelar</button>
            <button class="btn-primary text-xs px-3 py-1.5" :disabled="!canSave" @click="save(p)">{{ saving ? 'Guardando…' : 'Registrar rendición' }}</button>
          </div>
        </div>
        <button v-else class="btn-primary text-xs px-3 py-1.5" @click="open(p)">Registrar rendición</button>
      </div>
    </div>

    <details v-if="history.length" class="px-5 py-3 border-t border-gray-100">
      <summary class="text-xs font-medium text-gray-500 cursor-pointer">Rendiciones anteriores ({{ history.length }})</summary>
      <ul class="mt-2 space-y-1.5">
        <li v-for="h in history" :key="h.id" class="text-xs text-gray-600 flex justify-between gap-2 flex-wrap">
          <span>{{ formatDateTimeShort(h.createdAt) }} · {{ h.driver?.name ?? 'Repartidor' }} · {{ h.deliveriesCount }} entrega{{ h.deliveriesCount === 1 ? '' : 's' }}</span>
          <span :class="Number(h.difference) === 0 ? 'text-green-700' : 'text-amber-700'">
            {{ Number(h.cashReceived) < 0 ? 'Pagado' : 'Recibido' }} ${{ Math.abs(Number(h.cashReceived)).toFixed(2) }}<template v-if="Number(h.driverEarnings ?? 0) > 0"> · envíos ${{ Number(h.driverEarnings).toFixed(2) }}</template> · {{ differenceLabel(Number(h.difference)) }}<template v-if="h.note"> · «{{ h.note }}»</template>
          </span>
        </li>
      </ul>
    </details>
  </div>
</template>

<script setup lang="ts">
import { BanknotesIcon } from '@heroicons/vue/24/outline'
import { useDateFormat } from '~/composables/core/useDateFormat'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { useToast } from '~/composables/ui/useToast'
import {
  differenceLabel, settlementDifference, useDriverSettlements, type PendingSettlement,
} from '~/composables/delivery/useDriverSettlements'

const METHOD = { CASH: 'Efectivo', TRANSFER: 'Transferencia', PREPAID: 'Ya pagado' } as const
const { formatDateTimeShort } = useDateFormat()
const { pending, history, loading, load, settle } = useDriverSettlements()

const openId = ref<string | null>(null)
const received = ref<number>(0)
const note = ref('')
const saving = ref(false)
const error = ref<string | null>(null)

const current = computed(() => pending.value.find(p => p.driverId === openId.value) ?? null)
// Lo escrito es siempre positivo; el signo lo da el sentido de lo esperado
// (positivo: el repartidor entrega; negativo: el comercio le paga).
const signedReceived = computed(() => {
  const amount = Math.abs(Number(received.value) || 0)
  return Number(current.value?.netExpected ?? 0) < 0 ? -amount : amount
})
const diff = computed(() => (current.value ? settlementDifference(signedReceived.value, Number(current.value.netExpected)) : 0))
const canSave = computed(() =>
  !saving.value && Number.isFinite(Number(received.value)) && Number(received.value) >= 0 &&
  (diff.value === 0 || note.value.trim().length >= 5),
)

function open(p: PendingSettlement) {
  openId.value = p.driverId
  received.value = Math.abs(Number(p.netExpected))
  note.value = ''
  error.value = null
}
function close() { openId.value = null; error.value = null }

async function save(p: PendingSettlement) {
  if (!canSave.value) return
  saving.value = true
  error.value = null
  try {
    await settle({
      driverId: p.driverId,
      cashReceived: signedReceived.value,
      expectedNet: Number(p.netExpected),
      note: note.value.trim() || undefined,
    })
    useToast().success('Rendición registrada', `${p.driverName}: ${differenceLabel(diff.value)}`)
    close()
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo registrar la rendición')
    // Si lo esperado cambió, se recargan los números para revisarlos de nuevo.
    load().catch(() => null)
  } finally {
    saving.value = false
  }
}

defineExpose({ load })
onMounted(() => load().catch(() => null))
</script>
