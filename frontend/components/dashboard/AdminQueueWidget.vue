<template>
  <section class="bg-white rounded-2xl border border-gray-100 p-5 sm:p-6">
    <div class="flex items-center justify-between gap-3 mb-4">
      <div>
        <h2 class="text-sm sm:text-base font-semibold text-gray-900">Pendientes de revisión</h2>
        <p class="text-xs text-gray-400 mt-0.5">
          <template v-if="totalPending > 0">{{ totalPending }} en total · lo más antiguo primero</template>
          <template v-else>Nada esperando por ti</template>
        </p>
      </div>
      <button class="text-xs font-semibold text-gray-500 hover:text-gray-800" :disabled="loading" @click="load">
        {{ loading ? 'Actualizando…' : 'Actualizar' }}
      </button>
    </div>

    <p v-if="error" class="text-sm text-red-600">{{ error }}</p>
    <div v-else-if="loading && !items.length" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div v-for="i in 4" :key="i" class="h-16 rounded-xl bg-gray-100 animate-pulse" />
    </div>
    <p v-else-if="!items.length" class="text-sm text-gray-500">No tienes bandejas asignadas.</p>

    <ul v-else class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <li v-for="item in items" :key="item.key">
        <NuxtLink
          :to="item.to"
          class="flex items-center gap-3 rounded-xl border px-4 py-3 transition-colors"
          :class="rowClass(item)"
        >
          <span class="text-2xl font-black tabular-nums w-10 text-center" :class="item.count ? 'text-gray-900' : 'text-gray-300'">
            {{ item.count }}
          </span>
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-semibold truncate" :class="item.count ? 'text-gray-900' : 'text-gray-400'">{{ item.label }}</span>
            <span class="block text-xs truncate" :class="severityText(item)">
              {{ item.count ? `${waitingLabel(item.oldestAt)} · ${item.hint}` : 'Al día' }}
            </span>
          </span>
        </NuxtLink>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useAdminQueue, waitingLabel, waitingSeverity, type AdminQueueItem } from '~/composables/dashboard/useAdminQueue'

const { items, loading, error, load } = useAdminQueue()
const totalPending = computed(() => items.value.reduce((n, i) => n + i.count, 0))

function rowClass(item: AdminQueueItem) {
  if (!item.count) return 'border-gray-100 bg-gray-50'
  const s = waitingSeverity(item.oldestAt)
  if (s === 'overdue') return 'border-red-200 bg-red-50 hover:bg-red-100'
  if (s === 'late') return 'border-amber-200 bg-amber-50 hover:bg-amber-100'
  return 'border-gray-200 bg-white hover:bg-gray-50'
}

function severityText(item: AdminQueueItem) {
  if (!item.count) return 'text-gray-400'
  const s = waitingSeverity(item.oldestAt)
  return s === 'overdue' ? 'text-red-700' : s === 'late' ? 'text-amber-700' : 'text-gray-500'
}

onMounted(load)

// El dashboard refresca cada 60 s; esta cola también, para no mostrar
// pendientes ya resueltos por otro admin.
let timer: ReturnType<typeof setInterval>
onMounted(() => { timer = setInterval(load, 60_000) })
onUnmounted(() => clearInterval(timer))
defineExpose({ load })
</script>
