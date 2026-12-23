<template>
  <div class="card-premium p-6" data-testid="security-checklist">
    <div class="flex items-start justify-between gap-4 mb-5">
      <div class="flex items-center min-w-0">
        <div class="p-3 rounded-xl shadow-lg mr-3 bg-gradient-to-br" :class="toneClasses.icon">
          <ShieldCheckIcon class="h-6 w-6 text-white" />
        </div>
        <div class="min-w-0">
          <h3 class="text-xl font-bold text-gray-900">Seguridad de tu cuenta</h3>
          <p class="text-sm font-semibold" :class="toneClasses.text">{{ checklist.headline }}</p>
        </div>
      </div>
      <span class="flex-shrink-0 text-2xl font-black tabular-nums" :class="toneClasses.text">{{ checklist.percent }}%</span>
    </div>

    <div
      class="h-2 rounded-full bg-gray-100 overflow-hidden mb-5"
      role="progressbar"
      :aria-valuenow="checklist.percent"
      aria-valuemin="0"
      aria-valuemax="100"
      aria-label="Nivel de seguridad de la cuenta"
    >
      <div class="h-full rounded-full transition-all duration-500" :class="toneClasses.bar" :style="{ width: `${checklist.percent}%` }" />
    </div>

    <ul class="space-y-3">
      <li
        v-for="item in ordered"
        :key="item.id"
        class="flex items-start gap-3 rounded-xl border p-3"
        :class="item.done ? 'border-green-100 bg-green-50/60' : 'border-amber-200 bg-amber-50/60'"
      >
        <CheckCircleIcon v-if="item.done" class="h-5 w-5 flex-shrink-0 text-green-600 mt-0.5" aria-hidden="true" />
        <ExclamationCircleIcon v-else class="h-5 w-5 flex-shrink-0 text-amber-600 mt-0.5" aria-hidden="true" />
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold text-gray-900">
            {{ item.label }}
            <span class="sr-only">{{ item.done ? '(hecho)' : '(pendiente)' }}</span>
          </p>
          <p v-if="!item.done" class="text-xs text-gray-600 mt-0.5">{{ item.why }}</p>
        </div>
        <NuxtLink
          v-if="!item.done"
          :to="linkFor(item.to)"
          class="flex-shrink-0 text-xs font-bold text-workplace-red hover:underline whitespace-nowrap"
        >
          {{ item.cta }}
        </NuxtLink>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { CheckCircleIcon, ExclamationCircleIcon, ShieldCheckIcon } from '@heroicons/vue/24/outline'
import { buildSecurityChecklist, pendingFirst, type SecurityInput } from '~/utils/securityChecklist'

// Resumen del estado de seguridad de la cuenta (ver utils/securityChecklist.ts).
const props = defineProps<{
  input: SecurityInput
  /** Si las tarjetas de correo y teléfono están en otra página, su ruta (p. ej. /profile?seccion=seguridad). */
  anchorBase?: string
}>()

const linkFor = (to: string) => (to.startsWith('#') && props.anchorBase ? `${props.anchorBase}${to}` : to)

const checklist = computed(() => buildSecurityChecklist(props.input))
const ordered = computed(() => pendingFirst(checklist.value.items))
const toneClasses = computed(() => ({
  high: { icon: 'from-green-500 to-green-600', text: 'text-green-700', bar: 'bg-green-500' },
  medium: { icon: 'from-amber-500 to-amber-600', text: 'text-amber-700', bar: 'bg-amber-500' },
  low: { icon: 'from-red-500 to-red-600', text: 'text-red-700', bar: 'bg-red-500' },
})[checklist.value.level])
</script>
