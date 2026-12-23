<template>
  <article class="card p-4 space-y-3">
    <header class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h3 class="font-semibold text-gray-900 truncate">{{ order.lot.title }}</h3>
        <p class="text-xs text-gray-500">Entrega estimada: {{ shortDate(order.lot.deliveryAt) }}</p>
      </div>
      <div class="flex flex-col items-end gap-1 shrink-0">
        <span class="rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusTone(order.status)">{{ ORDER_STATUS_LABEL[order.status] }}</span>
        <span class="text-[11px] text-gray-500">Lote: {{ LOT_STATUS_LABEL[order.lot.status] }}</span>
      </div>
    </header>

    <ul class="text-sm divide-y divide-gray-100">
      <li v-for="i in order.items" :key="i.id" class="flex justify-between py-1">
        <span class="text-gray-700">{{ i.name }}</span>
        <span>
          <template v-if="i.finalKg !== null && i.finalKg !== i.requestedKg">
            <s class="text-gray-400">{{ formatKg(i.requestedKg) }}</s> {{ formatKg(i.finalKg) }}
          </template>
          <template v-else>{{ formatKg(i.finalKg ?? i.requestedKg) }}</template>
        </span>
      </li>
    </ul>

    <div class="rounded-xl bg-gray-50 p-3 text-sm space-y-1">
      <p class="flex justify-between"><span class="text-gray-500">Total</span><strong>{{ money(order.total, currency) }}</strong></p>
      <p v-if="order.depositDue > 0" class="flex justify-between gap-3">
        <span class="text-gray-500">Adelanto</span>
        <strong class="text-right" :class="order.depositConfirmed ? 'text-green-700' : 'text-amber-700'">
          {{ money(order.depositDue, currency) }} · {{ order.depositConfirmed ? 'recibido' : 'por pagar al organizador' }}
        </strong>
      </p>
    </div>

    <p v-if="order.lot.status === 'CANCELLED' && order.lot.cancelReason" class="text-sm text-red-700 bg-red-50 rounded-lg p-2">
      Lote cancelado: {{ order.lot.cancelReason }}
    </p>

    <div v-if="order.lot.requiresColdChain && order.lot.status !== 'OPEN' && order.lot.status !== 'CANCELLED'">
      <button class="text-sm font-semibold text-primary-700 hover:underline" @click="toggleReadings">
        {{ showReadings ? 'Ocultar temperaturas' : 'Ver temperaturas del viaje' }}
      </button>
      <ul v-if="showReadings" class="mt-2 space-y-1 text-sm">
        <li v-if="loadingReadings" class="text-gray-500">Cargando…</li>
        <li v-else-if="!readings.length" class="text-gray-500">Todavía no hay lecturas.</li>
        <li
          v-for="r in readings" :key="r.id"
          class="flex justify-between rounded-lg px-2 py-1" :class="r.outOfRange ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'"
        >
          <span>{{ STAGE_LABEL[r.stage] }}<span v-if="r.note" class="text-xs"> · {{ r.note }}</span></span>
          <strong>{{ r.tempC }} °C {{ r.outOfRange ? '· fuera de rango' : '' }}</strong>
        </li>
      </ul>
    </div>

    <ul v-if="order.claims?.length" class="text-xs space-y-1">
      <li v-for="c in order.claims" :key="c.id" class="rounded-lg bg-gray-50 p-2">
        <strong>{{ CLAIM_REASON_LABEL[c.reason] }}</strong> · {{ claimStatus(c.status) }}
        <span v-if="c.resolution" class="block text-gray-600">Respuesta: {{ c.resolution }}</span>
      </li>
    </ul>

    <footer class="flex flex-wrap justify-end gap-2">
      <button v-if="order.lot.status === 'OPEN' && order.status !== 'CANCELLED'" class="btn-secondary text-sm" @click="$emit('cancel', order)">
        Cancelar reserva
      </button>
      <button v-if="canClaim" class="btn-secondary text-sm" @click="$emit('claim', order)">Hacer un reclamo</button>
    </footer>
  </article>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { usePreorderLots, type LotReading, type MyOrder } from '~/composables/commerce/usePreorderLots'
import {
  CLAIM_REASON_LABEL, formatKg, LOT_STATUS_LABEL, ORDER_STATUS_LABEL, STAGE_LABEL, statusTone,
} from '~/utils/preorderLots'
import { money } from '~/utils/lotMoney'
import { shortDate } from '~/utils/lotDate'

const props = defineProps<{ order: MyOrder }>()
defineEmits<{ cancel: [order: MyOrder]; claim: [order: MyOrder] }>()

const { getLot } = usePreorderLots()
const showReadings = ref(false)
const loadingReadings = ref(false)
const readings = ref<LotReading[]>([])

const currency = computed(() => props.order.items[0]?.currencyCode ?? 'USD')
const canClaim = computed(() =>
  ['ARRIVED', 'DELIVERED'].includes(props.order.lot.status) && props.order.status !== 'CANCELLED',
)
const claimStatus = (s: string) => (s === 'OPEN' ? 'abierto' : s === 'RESOLVED' ? 'aceptado' : 'rechazado')

async function toggleReadings() {
  showReadings.value = !showReadings.value
  if (!showReadings.value || readings.value.length) return
  loadingReadings.value = true
  try {
    readings.value = (await getLot(props.order.lotId)).readings ?? []
  } catch {
    readings.value = []
  } finally {
    loadingReadings.value = false
  }
}
</script>
