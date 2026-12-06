<template>
  <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
    <div class="card p-5">
      <p class="text-sm text-gray-500">Ingresos de {{ monthLabel }}</p>
      <p class="text-2xl font-bold text-gray-900 mt-1 break-words">
        <span v-if="loadingStats" class="skeleton h-7 w-28 inline-block rounded" />
        <span v-else>{{ revenue.primary }}</span>
      </p>
      <p v-if="!loadingStats && revenue.secondary" class="text-xs text-gray-400">{{ revenue.secondary }}</p>
      <p v-if="!loadingStats && trend" class="text-xs mt-1" :class="trend.up ? 'text-green-600' : 'text-red-500'">
        {{ trend.text }}
      </p>
      <p v-else class="text-xs text-gray-400 mt-1">{{ stats.monthlyCompletedOrders }} pedidos completados</p>
    </div>
    <div class="card p-5">
      <p class="text-sm text-gray-500">Pedidos activos</p>
      <p class="text-2xl font-bold text-indigo-600 mt-1">
        <span v-if="loadingStats" class="skeleton h-7 w-16 inline-block rounded" />
        <span v-else>{{ stats.activeOrders }}</span>
      </p>
      <p class="text-xs text-gray-400 mt-1">{{ stats.pendingOrders }} pendientes</p>
    </div>
    <div class="card p-5">
      <p class="text-sm text-gray-500">Por cobrar</p>
      <p class="text-2xl font-bold mt-1 break-words" :class="stats.unpaid.count > 0 ? 'text-amber-600' : 'text-gray-900'">
        <span v-if="loadingStats" class="skeleton h-7 w-24 inline-block rounded" />
        <span v-else>{{ unpaid.primary }}</span>
      </p>
      <p class="text-xs text-gray-400 mt-1">
        {{ stats.unpaid.count }} pedido{{ stats.unpaid.count === 1 ? '' : 's' }} sin cobrar
      </p>
    </div>
    <div class="card p-5">
      <p class="text-sm text-gray-500">Ticket promedio de {{ monthLabel }}</p>
      <p class="text-2xl font-bold text-gray-900 mt-1 break-words">
        <span v-if="loadingStats" class="skeleton h-7 w-24 inline-block rounded" />
        <span v-else>{{ avgTicket.primary }}</span>
      </p>
      <p class="text-xs text-gray-400 mt-1">
        por pedido completado<template v-if="stats.cancelledOrders > 0"> · {{ stats.cancelledOrders }} cancelados en total</template>
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { OrderStats } from '~/composables/catalog/useMerchantOrders'
import type { MoneyParts } from '~/utils/money'

const props = defineProps<{
  stats: OrderStats
  loadingStats: boolean
  formatMoneyParts: (n: number) => MoneyParts
}>()

// El mes se nombra con la zona horaria del negocio (la misma con que el
// servidor calculó la ventana), no con la del navegador.
const monthLabel = computed(() => {
  const from = props.stats.period?.from
  if (!from) return 'este mes'
  return new Intl.DateTimeFormat('es-VE', { month: 'long', timeZone: props.stats.period?.timeZone ?? 'America/Caracas' })
    .format(new Date(new Date(from).getTime() + 12 * 3600_000))
})

const revenue = computed(() => props.formatMoneyParts(props.stats.monthlyRevenue))
const unpaid = computed(() => props.formatMoneyParts(props.stats.unpaid.amount))
const avgTicket = computed(() => props.formatMoneyParts(props.stats.avgTicket))

// Comparación con el mes anterior; sin base (0) no se inventa un porcentaje.
const trend = computed(() => {
  const prev = props.stats.previousMonthlyRevenue
  const cur = props.stats.monthlyRevenue
  if (!prev || prev <= 0) return null
  const pct = ((cur - prev) / prev) * 100
  const abs = Math.abs(pct)
  const shown = abs > 999 ? '>999' : abs.toFixed(abs < 10 ? 1 : 0)
  return { up: pct >= 0, text: `${pct >= 0 ? '▲' : '▼'} ${shown}% vs. mes anterior` }
})
</script>

<style scoped>
.skeleton {
  @apply bg-gray-200 animate-pulse;
}
</style>
