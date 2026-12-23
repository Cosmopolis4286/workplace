<template>
  <article class="card p-4 space-y-3">
    <header class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h3 class="font-semibold text-gray-900 truncate">{{ lot.title }}</h3>
        <p class="text-xs text-gray-500">
          Desde {{ lot.origin }} · {{ lot.organizer.firstName }} {{ lot.organizer.lastName }}
        </p>
      </div>
      <span class="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusTone(lot.status)">
        {{ LOT_STATUS_LABEL[lot.status] }}
      </span>
    </header>

    <ul class="text-sm divide-y divide-gray-100">
      <li v-for="p in lot.products" :key="p.id" class="flex justify-between py-1">
        <span class="text-gray-700">{{ p.name }} <span class="text-xs text-gray-400">{{ PRESENTATION_LABEL[p.presentation] }}</span></span>
        <strong>{{ money(p.pricePerKg, p.currencyCode) }}/kg</strong>
      </li>
    </ul>

    <div>
      <div class="flex justify-between text-xs text-gray-600 mb-1">
        <span>{{ formatKg(lot.reservedKg) }} reservados de {{ formatKg(lot.minKg) }} mínimos</span>
        <span>{{ minProgressPct(lot.reservedKg, lot.minKg) }} %</span>
      </div>
      <div class="h-2 rounded-full bg-gray-100 overflow-hidden" role="progressbar" :aria-valuenow="minProgressPct(lot.reservedKg, lot.minKg)" aria-valuemin="0" aria-valuemax="100">
        <div class="h-full bg-green-500 transition-all" :style="{ width: minProgressPct(lot.reservedKg, lot.minKg) + '%' }" />
      </div>
      <p class="mt-1 text-xs" :class="kgToMin(lot.reservedKg, lot.minKg) > 0 ? 'text-amber-700' : 'text-green-700'">
        <template v-if="kgToMin(lot.reservedKg, lot.minKg) > 0">Faltan {{ formatKg(kgToMin(lot.reservedKg, lot.minKg)) }} para que salga el viaje.</template>
        <template v-else>Ya se juntó el mínimo: el viaje sale.</template>
      </p>
    </div>

    <dl class="grid grid-cols-2 gap-2 text-xs text-gray-600">
      <div><dt class="text-gray-400">Reserva hasta</dt><dd class="font-medium">{{ shortDate(lot.cutoffAt) }} ({{ cutoffCountdown(lot.cutoffAt) }})</dd></div>
      <div><dt class="text-gray-400">Entrega estimada</dt><dd class="font-medium">{{ shortDate(lot.deliveryAt) }}</dd></div>
      <div v-if="lot.pickupPoint"><dt class="text-gray-400">Retiro</dt><dd class="font-medium">{{ lot.pickupPoint }}</dd></div>
      <div v-if="lot.depositPct > 0"><dt class="text-gray-400">Adelanto</dt><dd class="font-medium">{{ lot.depositPct }} % al organizador</dd></div>
    </dl>
    <p v-if="lot.requiresColdChain" class="text-xs text-sky-700 bg-sky-50 rounded-lg px-2 py-1">
      Cadena de frío: se registra la temperatura (máx. {{ lot.maxTempC }} °C) y la ves en tu pedido.
    </p>
    <p v-if="lot.description" class="text-sm text-gray-600 whitespace-pre-line">{{ lot.description }}</p>

    <footer class="flex items-center justify-between gap-2">
      <span v-if="lot.myOrderStatus && lot.myOrderStatus !== 'CANCELLED'" class="text-xs text-green-700 font-medium">
        Ya reservaste ({{ ORDER_STATUS_LABEL[lot.myOrderStatus] }})
      </span>
      <span v-else />
      <button v-if="canReserve" class="btn-primary text-sm" @click="$emit('reserve', lot)">
        {{ lot.myOrderStatus && lot.myOrderStatus !== 'CANCELLED' ? 'Cambiar mi reserva' : 'Reservar' }}
      </button>
    </footer>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Lot } from '~/composables/commerce/usePreorderLots'
import {
  cutoffCountdown, formatKg, kgToMin, LOT_STATUS_LABEL, minProgressPct,
  ORDER_STATUS_LABEL, PRESENTATION_LABEL, statusTone,
} from '~/utils/preorderLots'
import { money } from '~/utils/lotMoney'
import { shortDate } from '~/utils/lotDate'

const props = defineProps<{ lot: Lot; reservable?: boolean }>()
defineEmits<{ reserve: [lot: Lot] }>()
const canReserve = computed(() => props.reservable && props.lot.status === 'OPEN')
</script>
