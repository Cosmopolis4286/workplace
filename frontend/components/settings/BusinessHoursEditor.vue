<template>
  <div class="space-y-2">
    <div
      v-for="d in WEEK_DAYS"
      :key="d"
      class="rounded-xl border border-gray-200 p-3"
    >
      <div class="flex items-center justify-between gap-3">
        <label class="flex items-center gap-2 text-sm font-semibold text-gray-700">
          <input
            type="checkbox"
            :checked="modelValue[d].length > 0"
            class="h-4 w-4 rounded border-gray-300"
            @change="toggleDay(d, ($event.target as HTMLInputElement).checked)"
          >
          {{ DAY_LABELS[d] }}
        </label>
        <span v-if="modelValue[d].length === 0" class="text-xs text-gray-400">Cerrado</span>
        <button
          v-else-if="modelValue[d].length < MAX_RANGES_PER_DAY"
          type="button"
          class="text-xs font-medium text-blue-600 hover:underline"
          @click="addRange(d)"
        >
          + Otra franja
        </button>
      </div>

      <div
        v-for="(range, i) in modelValue[d]"
        :key="i"
        class="mt-2 flex items-center gap-2"
      >
        <input
          v-model="range.open"
          type="time"
          step="300"
          :aria-label="`${DAY_LABELS[d]}: apertura`"
          class="time-input"
        >
        <span class="text-gray-400">–</span>
        <input
          v-model="range.close"
          type="time"
          step="300"
          :aria-label="`${DAY_LABELS[d]}: cierre`"
          class="time-input"
        >
        <button
          type="button"
          class="ml-1 text-gray-400 hover:text-red-600"
          :aria-label="`Quitar franja de ${DAY_LABELS[d]}`"
          @click="removeRange(d, i)"
        >
          ✕
        </button>
      </div>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2">
      <button type="button" class="text-xs font-medium text-blue-600 hover:underline" @click="copyFirstToAll">
        Copiar el primer día abierto a todos
      </button>
      <span class="text-xs text-gray-400">Si cierras después de medianoche, pon el cierre menor (18:00 – 02:00).</span>
    </div>
    <p v-if="error" class="text-sm text-red-600" role="alert">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import {
  WEEK_DAYS, DAY_LABELS, MAX_RANGES_PER_DAY, type WeekDay, type TimeRange,
} from '~/utils/businessHours'

const props = defineProps<{
  modelValue: Record<WeekDay, TimeRange[]>
  error?: string | null
}>()

// El objeto se edita en sitio (inputs enlazados con v-model); el padre lo
// valida y lo envía al guardar.
function toggleDay(d: WeekDay, on: boolean) {
  props.modelValue[d] = on ? [{ open: '09:00', close: '18:00' }] : []
}
function addRange(d: WeekDay) {
  const last = props.modelValue[d][props.modelValue[d].length - 1]
  props.modelValue[d].push({ open: last?.close ?? '09:00', close: '' })
}
function removeRange(d: WeekDay, i: number) {
  props.modelValue[d].splice(i, 1)
}
function copyFirstToAll() {
  const src = WEEK_DAYS.find(d => props.modelValue[d].length > 0)
  if (!src) return
  const ranges = props.modelValue[src]
  for (const d of WEEK_DAYS) {
    props.modelValue[d] = ranges.map(r => ({ ...r }))
  }
}
</script>

<style scoped>
.time-input {
  @apply rounded-lg border-2 border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-4 focus:ring-red-500 focus:border-red-500;
}
</style>
