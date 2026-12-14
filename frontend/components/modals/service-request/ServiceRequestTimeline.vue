<template>
  <div>
    <p class="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-3">Estado del proceso</p>

    <!-- 5 etapas: caben en cualquier ancho, sin scroll horizontal -->
    <ol class="flex items-start" aria-label="Progreso de la solicitud">
      <template v-for="(stage, i) in STAGES" :key="stage.key">
        <li class="flex flex-col items-center w-16 flex-shrink-0 sm:w-20" :aria-current="i === currentIndex ? 'step' : undefined">
          <div class="h-8 w-8 rounded-full flex items-center justify-center border-2 transition-all" :class="stageClass(i)">
            <component :is="stage.icon" class="h-4 w-4" />
          </div>
          <span class="text-xs mt-1.5 text-center leading-tight" :class="i <= currentIndex ? 'text-gray-900 font-semibold' : 'text-gray-400'">
            {{ stage.label }}
          </span>
        </li>
        <div v-if="i < STAGES.length - 1" class="h-0.5 flex-1 mt-4 rounded transition-colors" :class="i < currentIndex ? 'bg-red-400' : 'bg-gray-200'" />
      </template>
    </ol>

    <!-- Detalle del paso actual -->
    <div v-if="detail" class="mt-3 rounded-xl px-3 py-2.5 flex flex-wrap items-center gap-x-2 gap-y-1" :class="status === 'PAUSED' ? 'bg-amber-50' : 'bg-gray-50'">
      <span class="text-xs font-bold" :class="status === 'PAUSED' ? 'text-amber-700' : 'text-gray-800'">Ahora: {{ detail }}</span>
      <span v-if="since" class="text-[11px] text-gray-400" :title="formatDateTime(since)">· {{ timeAgo(since) }}</span>
      <p v-if="hint" class="w-full text-xs text-gray-500">{{ hint }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { InboxIcon, PhoneArrowUpRightIcon, WrenchScrewdriverIcon, CheckCircleIcon, FlagIcon } from '@heroicons/vue/24/outline'
import { nextStepHint } from '~/utils/serviceRequestFilters'

const props = defineProps<{
  status: string
  createdAt: string
  statusUpdatedAt?: string
  isProvider?: boolean
  escrowStatus?: string | null
  formatDateTime: (d: string) => string
  timeAgo: (d: string) => string
}>()

const STAGES = [
  { key: 'received', label: 'Recibida', icon: InboxIcon, statuses: ['PENDING', 'SEEN'] },
  { key: 'accepted', label: 'Aceptada', icon: PhoneArrowUpRightIcon, statuses: ['CONTACTED'] },
  { key: 'active', label: 'En curso', icon: WrenchScrewdriverIcon, statuses: ['SCHEDULED', 'PREPARING', 'ON_THE_WAY', 'IN_PROGRESS', 'PAUSED', 'AWAITING_DELIVERY'] },
  { key: 'review', label: 'Confirmación', icon: CheckCircleIcon, statuses: ['COMPLETION_PENDING'] },
  { key: 'closed', label: 'Cerrada', icon: FlagIcon, statuses: ['CLOSED'] },
]

const DETAIL: Record<string, string> = {
  PENDING: 'Pendiente de respuesta',
  SEEN: 'Vista por el proveedor',
  CONTACTED: 'Aceptada, falta coordinar',
  SCHEDULED: 'Programada',
  PREPARING: 'En preparación',
  ON_THE_WAY: 'En camino',
  IN_PROGRESS: 'Trabajo en progreso',
  PAUSED: 'En pausa',
  AWAITING_DELIVERY: 'Pendiente de entrega',
  COMPLETION_PENDING: 'Esperando confirmación',
  CLOSED: 'Cerrada',
}

const currentIndex = computed(() => STAGES.findIndex((s) => s.statuses.includes(props.status)))
const detail = computed(() => DETAIL[props.status] ?? '')
const since = computed(() => props.status === 'PENDING' ? props.createdAt : props.statusUpdatedAt ?? null)
const hint = computed(() => {
  if (['CLOSED', 'CANCELLED', 'REJECTED'].includes(props.status)) return ''
  return nextStepHint(props.status, props.isProvider ? 'provider' : 'client', props.escrowStatus)
})

function stageClass(i: number) {
  if (i === currentIndex.value) return props.status === 'PAUSED' ? 'border-amber-500 bg-amber-500 text-white' : 'border-red-500 bg-red-500 text-white'
  if (i < currentIndex.value) return 'border-red-300 bg-red-100 text-red-600'
  return 'border-gray-200 bg-white text-gray-300'
}
</script>
