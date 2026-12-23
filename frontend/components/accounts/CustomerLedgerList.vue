<template>
  <div class="space-y-4">
    <div v-if="queue.length > 0" class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
      <p class="text-sm text-amber-900">
        <strong>{{ queue.length }}</strong> {{ queue.length === 1 ? 'cliente vencido' : 'clientes vencidos' }} sin recordatorio reciente.
      </p>
      <button class="btn-primary text-sm" @click="showQueue = true">Cobrar a los vencidos</button>
    </div>
    <div class="card divide-y divide-gray-100">
      <template v-if="loading">
        <div v-for="i in 3" :key="i" class="p-4 flex items-center gap-4">
          <div class="skeleton h-4 w-48 rounded flex-1" />
          <div class="skeleton h-6 w-20 rounded" />
        </div>
      </template>

      <div v-else-if="rows.length === 0" class="p-12 text-center">
        <BookOpenIcon class="h-12 w-12 text-gray-300 mx-auto mb-3" />
        <p class="text-gray-500">Nadie te debe por ahora</p>
        <p class="text-xs text-gray-400 mt-1">Cuando fíes a un cliente, aquí verás cuánto debe y desde cuándo.</p>
        <button class="btn-primary mt-4 text-sm" @click="$emit('create')">Registrar fiado</button>
      </div>

      <template v-else>
        <div
          v-for="row in sortedRows"
          :key="row.customer?.id ?? 'sin-cliente'"
          class="p-4 flex flex-wrap items-center gap-3 hover:bg-gray-50 transition-colors"
        >
          <button
            class="flex-1 min-w-[10rem] text-left"
            :disabled="!row.customer"
            @click="row.customer && $emit('open', row.customer.id)"
          >
            <p class="font-medium text-gray-900 truncate">
              {{ row.customer?.name ?? 'Sin cliente asociado' }}
              <span v-if="row.overLimit" class="ml-1 badge bg-red-100 text-red-700">Pasó su tope</span>
              <span
                v-if="row.maxDaysOverdue > 0"
                class="ml-1 badge bg-amber-100 text-amber-800"
                :title="`${row.overdueCount} cuenta(s) vencida(s)`"
              >Vencido · {{ row.maxDaysOverdue }} d</span>
            </p>
            <p class="text-sm text-gray-500">
              {{ row.openCount }} {{ row.openCount === 1 ? 'cuenta' : 'cuentas' }} · debe desde hace {{ daysAgo(row.oldestOpenAt) }}
              <template v-if="row.lastPaymentAt"> · último abono hace {{ daysAgo(row.lastPaymentAt) }}</template>
              <template v-if="reminderAgeLabel(row.lastRemindedAt)"> · {{ reminderAgeLabel(row.lastRemindedAt) }}</template>
            </p>
          </button>

          <div class="text-right flex-shrink-0">
            <p class="font-semibold text-gray-900">${{ fmt(row.balanceUsd) }}</p>
            <p v-if="vesPerUsd" class="text-xs text-gray-400">≈ Bs {{ fmt(row.balanceUsd * vesPerUsd) }}</p>
            <p v-if="row.customer?.creditLimitUsd != null" class="text-xs text-gray-400">
              tope ${{ fmt(row.customer.creditLimitUsd) }}
            </p>
          </div>

          <a
            v-if="row.customer"
            :href="reminderUrl(row)"
            target="_blank"
            rel="noopener"
            class="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium"
            :class="wasRemindedRecently(row.lastRemindedAt)
              ? 'border-gray-200 bg-gray-50 text-gray-500 hover:bg-gray-100'
              : 'border-green-200 bg-green-50 text-green-700 hover:bg-green-100'"
            @click="row.customer && markReminded(row.customer.id)"
            :title="row.customer.phone ? 'Abre tu WhatsApp con el mensaje listo' : 'Sin teléfono: elige el contacto en WhatsApp'"
          >
            <ChatBubbleLeftEllipsisIcon class="h-4 w-4" />
            Recordar
          </a>
        </div>
      </template>
    </div>
    <CollectionQueueModal
      :open="showQueue"
      :queue="frozenQueue"
      :commerce-name="commerce?.name"
      :ves-per-usd="vesPerUsd"
      @close="showQueue = false"
    />
    <p class="text-xs text-gray-400">
      Los saldos están en dólares a la tasa del día de cada venta. El recordatorio lo envías tú desde tu WhatsApp.
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import CollectionQueueModal from '~/components/accounts/CollectionQueueModal.vue'
import { BookOpenIcon, ChatBubbleLeftEllipsisIcon } from '@heroicons/vue/24/outline'
import type { LedgerRow } from '~/composables/commerce/useAccounts'
import { useDualPrice } from '~/composables/catalog/useDualPrice'
import { useAuth } from '~/composables/auth/useAuth'
import { fiadoReminderText, fiadoReminderUrl } from '~/utils/fiadoReminder'
import { sortForCollection, collectionQueue, reminderAgeLabel, wasRemindedRecently } from '~/utils/fiadoLedger'
import { useAccounts } from '~/composables/commerce/useAccounts'

const props = defineProps<{ rows: LedgerRow[]; loading: boolean }>()
defineEmits<{ create: []; open: [customerId: string] }>()

const { markReminded } = useAccounts()
// Lo vencido primero: es lo que más urge cobrar.
const sortedRows = computed(() => sortForCollection(props.rows))
const queue = computed(() => collectionQueue(props.rows))
const showQueue = ref(false)
// Copia al abrir: marcar «recordado» recarga la lista y la cola no debe cambiar a medias.
const frozenQueue = ref<LedgerRow[]>([])
watch(showQueue, (v) => { if (v) frozenQueue.value = [...queue.value] })
const { loadRate, vesPerUsd } = useDualPrice()
const { commerce } = useAuth()
onMounted(() => { loadRate() })

const fmt = (n: number) =>
  new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)

function daysAgo(iso: string) {
  const days = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000))
  if (days === 0) return 'hoy'
  return days === 1 ? '1 día' : `${days} días`
}

function reminderUrl(row: LedgerRow) {
  const text = fiadoReminderText({
    customerName: row.customer?.name ?? '',
    commerceName: commerce.value?.name,
    balanceUsd: row.balanceUsd,
    vesPerUsd: vesPerUsd.value,
  })
  return fiadoReminderUrl(row.customer?.phone, text)
}
</script>

<style scoped>
.badge { @apply inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium; }
.skeleton { @apply bg-gray-200 animate-pulse; }
</style>
