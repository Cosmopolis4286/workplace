<template>
  <div v-if="scheduledSubscription" class="mb-6 flex flex-col gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-4 sm:flex-row sm:items-center sm:justify-between">
    <div class="flex items-start gap-3">
      <CalendarDaysIcon class="mt-0.5 h-5 w-5 flex-shrink-0 text-blue-600" />
      <div class="text-sm text-blue-900">
        <p class="font-semibold">
          Pasarás al plan {{ scheduledSubscription.plan?.name }} el {{ formatDateLong(scheduledSubscription.startAt) }}
        </p>
        <p class="mt-0.5 text-blue-800">
          Hasta entonces sigues con tu plan actual y todo lo que incluye.
        </p>
      </div>
    </div>
    <button
      class="self-start rounded-lg border border-blue-300 bg-white px-3 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-60 sm:self-auto"
      :disabled="cancelling"
      @click="cancel"
    >
      {{ cancelling ? 'Cancelando…' : 'Mantener mi plan' }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { CalendarDaysIcon } from '@heroicons/vue/24/outline'
import type { Subscription } from '~/composables/commerce/usePlans'

// Aviso de un cambio a plan gratuito ya programado, con la salida a mano:
// "Mantener mi plan" lo cancela y el plan de pago sigue renovable.
defineProps<{
  scheduledSubscription: Subscription | null
  formatDateLong: (iso: string) => string
}>()

const emit = defineEmits<{ cancel: [] }>()
const cancelling = ref(false)

function cancel() {
  cancelling.value = true
  emit('cancel')
  setTimeout(() => { cancelling.value = false }, 1500)
}
</script>
