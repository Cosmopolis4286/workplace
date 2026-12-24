<template>
  <section v-if="visible" class="bg-white rounded-2xl border border-gray-100 p-5 sm:p-6">
    <div class="flex items-center justify-between gap-3 mb-4">
      <div>
        <h2 class="text-sm sm:text-base font-semibold text-gray-900">{{ title }}</h2>
        <p class="text-xs text-gray-400 mt-0.5">
          <template v-if="totalPending > 0">{{ totalPending }} en total · lo más urgente primero</template>
          <template v-else>Nada esperando por ti</template>
        </p>
      </div>
      <button class="inline-flex items-center min-h-[44px] sm:min-h-0 text-xs font-semibold text-gray-500 hover:text-gray-800" :disabled="loading" @click="load">
        {{ loading ? 'Actualizando…' : 'Actualizar' }}
      </button>
    </div>

    <p v-if="error" class="text-sm text-red-600">{{ error }}</p>
    <div v-else-if="loading && !items.length" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div v-for="i in 4" :key="i" class="h-16 rounded-xl bg-gray-100 animate-pulse" />
    </div>
    <p v-else-if="!items.length" class="text-sm text-gray-500">No hay nada que mostrar todavía.</p>

    <ul v-else class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <li v-for="item in items" :key="item.key">
        <NuxtLink
          :to="item.to"
          class="flex items-center gap-3 rounded-xl border px-4 py-3 transition-colors"
          :class="rowClass(item)"
        >
          <span class="text-2xl font-black tabular-nums min-w-10 text-center" :class="item.count ? 'text-gray-900' : 'text-gray-300'">
            {{ item.metric ?? item.count }}
          </span>
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-semibold truncate" :class="item.count ? 'text-gray-900' : 'text-gray-400'">{{ item.label }}</span>
            <span class="block text-xs truncate" :class="severityText(item)">
              {{ item.count ? rowText(item) : 'Al día' }}
            </span>
          </span>
        </NuxtLink>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { startAdaptiveInterval } from '~/utils/adaptiveInterval'
import { useDataSaver } from '~/composables/core/useDataSaver'
import { useWorkQueue, waitingLabel, itemSeverity, type WorkQueueItem, type WorkQueueSource } from '~/composables/dashboard/useWorkQueue'

// hideWhenEmpty: un cliente sin nada en marcha no necesita una tarjeta vacía.
const props = defineProps<{ source: WorkQueueSource; title: string; hideWhenEmpty?: boolean }>()

const { items, loading, error, load } = useWorkQueue(props.source)
const loaded = ref(false)
const visible = computed(() => !(props.hideWhenEmpty && loaded.value && !error.value && !items.value.length))
const totalPending = computed(() => items.value.reduce((n, i) => n + (i.metric ? 0 : i.count), 0))

function rowText(item: WorkQueueItem) {
  // Admin: siempre "desde cuándo espera"; vendedor: solo si la fecha lo es
  // (una cita o un vencimiento ya traen su texto en el hint).
  const age = props.source === 'admin-queue' || item.waiting ? `${waitingLabel(item.oldestAt)} · ` : ''
  return `${age}${item.hint}`
}

function rowClass(item: WorkQueueItem) {
  if (!item.count) return 'border-gray-100 bg-gray-50'
  const s = itemSeverity(item)
  if (s === 'overdue') return 'border-red-200 bg-red-50 hover:bg-red-100'
  if (s === 'late') return 'border-amber-200 bg-amber-50 hover:bg-amber-100'
  return 'border-gray-200 bg-white hover:bg-gray-50'
}

function severityText(item: WorkQueueItem) {
  if (!item.count) return 'text-gray-400'
  const s = itemSeverity(item)
  return s === 'overdue' ? 'text-red-700' : s === 'late' ? 'text-amber-700' : 'text-gray-500'
}

// Se refresca cada 60 s (solo con la pestaña a la vista) para no mostrar
// pendientes ya resueltos.
let stopTimer: (() => void) | null = null
const { intervalFactor } = useDataSaver()
onMounted(() => {
  load().finally(() => { loaded.value = true })
  stopTimer = startAdaptiveInterval(() => { if (!document.hidden) load() }, 60_000, intervalFactor)
})
onUnmounted(() => stopTimer?.())
defineExpose({ load })
</script>
