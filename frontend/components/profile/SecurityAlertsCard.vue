<template>
  <div class="card-premium p-6" data-testid="security-alerts">
    <div class="flex items-center mb-5">
      <div class="p-3 bg-gradient-to-br from-slate-500 to-slate-600 rounded-xl shadow-lg mr-3">
        <BellAlertIcon class="h-6 w-6 text-white" />
      </div>
      <div>
        <h3 class="text-xl font-bold text-gray-900">Alertas de seguridad</h3>
        <p class="text-sm text-gray-500">Lo inusual que detectamos en tu cuenta</p>
      </div>
    </div>

    <div v-if="loading" class="space-y-2">
      <div v-for="i in 2" :key="i" class="h-14 bg-gray-100 rounded-xl animate-pulse" />
    </div>

    <p v-else-if="failed" class="text-sm text-gray-500">
      No pudimos cargar las alertas ahora.
      <button type="button" class="font-semibold text-workplace-red hover:underline" @click="load">Reintentar</button>
    </p>

    <div v-else-if="rows.length === 0" class="flex items-center gap-3 rounded-xl border border-green-100 bg-green-50 p-4">
      <CheckCircleIcon class="h-6 w-6 text-green-600 flex-shrink-0" aria-hidden="true" />
      <p class="text-sm text-green-800">Sin alertas recientes. Todo se ve normal.</p>
    </div>

    <template v-else>
      <div
        v-if="attention > 0"
        class="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        role="status"
      >
        <p class="font-semibold">
          {{ attention === 1 ? '1 alerta pide tu atención' : `${attention} alertas piden tu atención` }} (últimos 30 días).
        </p>
        <p class="mt-1">
          Si no reconoces la actividad, cierra tus sesiones y cambia tu contraseña.
        </p>
        <button
          type="button"
          class="mt-3 rounded-lg bg-workplace-red px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
          :disabled="closing"
          @click="closeAll"
        >
          {{ closing ? 'Cerrando…' : 'Cerrar todas mis sesiones' }}
        </button>
      </div>

      <ul class="space-y-2">
        <li
          v-for="(row, i) in rows"
          :key="i"
          class="flex items-start gap-3 rounded-xl border p-3"
          :class="TONE[row.view.tone].box"
        >
          <span class="mt-1.5 h-2 w-2 flex-shrink-0 rounded-full" :class="TONE[row.view.tone].dot" aria-hidden="true" />
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-gray-900">{{ row.view.title }}</p>
            <p v-if="row.view.detail" class="text-xs text-gray-600 mt-0.5">{{ row.view.detail }}</p>
          </div>
          <span class="flex-shrink-0 text-xs text-gray-400 whitespace-nowrap">{{ row.when }}</span>
        </li>
      </ul>
      <button
        v-if="events.length > LIMIT"
        type="button"
        class="mt-3 text-xs font-semibold text-gray-500 hover:text-gray-800"
        @click="showAll = !showAll"
      >
        {{ showAll ? 'Ver menos' : `Ver las ${events.length} anteriores` }}
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { BellAlertIcon, CheckCircleIcon } from '@heroicons/vue/24/outline'
import { useAuth } from '~/composables/auth/useAuth'
import {
  attentionEvents,
  describeSecurityEvent,
  relativeTime,
  type EventTone,
  type SecurityEvent,
} from '~/utils/securityEvents'

const emit = defineEmits<{ success: [message: string]; error: [err: unknown] }>()

const { getSecurityEvents, revokeAllSessions } = useAuth()

const LIMIT = 5
const TONE: Record<EventTone, { box: string; dot: string }> = {
  danger: { box: 'border-red-200 bg-red-50/60', dot: 'bg-red-500' },
  warning: { box: 'border-amber-200 bg-amber-50/60', dot: 'bg-amber-500' },
  info: { box: 'border-gray-100 bg-gray-50', dot: 'bg-gray-400' },
}

const events = ref<SecurityEvent[]>([])
const loading = ref(true)
const failed = ref(false)
const showAll = ref(false)
const closing = ref(false)
const now = ref(Date.now())

const attention = computed(() => attentionEvents(events.value, now.value).length)
const rows = computed(() =>
  (showAll.value ? events.value : events.value.slice(0, LIMIT)).map((e) => ({
    view: describeSecurityEvent(e),
    when: relativeTime(e.timestamp, now.value),
  })),
)

async function load() {
  loading.value = true
  failed.value = false
  try {
    now.value = Date.now()
    events.value = await getSecurityEvents()
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

async function closeAll() {
  closing.value = true
  try {
    await revokeAllSessions()
    emit('success', 'Cerraste todas tus sesiones. Cambia tu contraseña si no reconocías la actividad.')
  } catch (err) {
    emit('error', err)
  } finally {
    closing.value = false
  }
}

onMounted(load)
</script>
