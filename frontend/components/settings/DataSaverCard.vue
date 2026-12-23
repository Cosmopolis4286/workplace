<template>
  <div class="card-premium p-6">
    <div class="flex items-center mb-6">
      <div class="p-3 bg-gradient-to-br from-emerald-500 to-emerald-600 rounded-xl shadow-lg mr-3">
        <SignalIcon class="h-6 w-6 text-white" />
      </div>
      <div>
        <h3 class="text-xl font-bold text-gray-900">Ahorro de datos</h3>
        <p
          class="text-xs mt-0.5"
          :class="enabled ? 'text-emerald-700 font-semibold' : 'text-gray-500'"
          role="status"
        >
          {{ statusText }}
        </p>
      </div>
    </div>

    <fieldset class="space-y-2">
      <legend class="sr-only">Cuándo ahorrar datos</legend>
      <label
        v-for="option in options"
        :key="option.value"
        class="flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors"
        :class="mode === option.value ? 'border-emerald-400 bg-emerald-50' : 'border-gray-200 hover:bg-gray-50'"
      >
        <input
          type="radio"
          name="data-saver-mode"
          class="mt-1"
          :value="option.value"
          :checked="mode === option.value"
          @change="setMode(option.value)"
        />
        <span>
          <span class="block text-sm font-semibold text-gray-800">{{ option.label }}</span>
          <span class="block text-xs text-gray-500">{{ option.hint }}</span>
        </span>
      </label>
    </fieldset>

    <p class="text-xs text-gray-500 mt-4 leading-relaxed">
      Con el ahorro activo las fotos se cargan en un tamaño menor y las actualizaciones en segundo plano
      (tasas, pendientes, panel) se espacian. Los chats y las entregas en curso no cambian. Se aplica al instante.
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { SignalIcon } from '@heroicons/vue/24/outline'
import { useDataSaver } from '~/composables/core/useDataSaver'
import type { DataSaverMode, SaverReason } from '~/utils/dataSaver'

const { mode, enabled, reason, setMode } = useDataSaver()

const options: Array<{ value: DataSaverMode; label: string; hint: string }> = [
  { value: 'auto', label: 'Automático', hint: 'Se activa solo si tu teléfono tiene el ahorro de datos encendido o la red es muy lenta (2G).' },
  { value: 'cellular', label: 'Solo con datos móviles', hint: 'Además, siempre que uses datos móviles.' },
  { value: 'on', label: 'Siempre', hint: 'Ahorrar datos en cualquier red.' },
  { value: 'off', label: 'Nunca', hint: 'Cargar todo en su tamaño completo.' },
]

const REASON_TEXT: Record<SaverReason, string> = {
  forced: 'Activo: lo pediste tú',
  system: 'Activo: tu teléfono tiene el ahorro de datos encendido',
  slow: 'Activo: la red es muy lenta',
  cellular: 'Activo: estás con datos móviles',
}
const statusText = computed(() => (reason.value ? REASON_TEXT[reason.value] : 'Desactivado ahora mismo'))
</script>
