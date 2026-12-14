<template>
  <div class="space-y-4">
    <div>
      <h3 class="text-xs font-bold text-gray-800 uppercase tracking-wide mb-2">Modalidad</h3>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="opt in modalityOptions" :key="opt.value" type="button"
          class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
          :class="filters.modality === opt.value ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'"
          :aria-pressed="filters.modality === opt.value"
          @click="$emit('change', { modality: filters.modality === opt.value ? '' : opt.value })"
        >{{ opt.label }}</button>
      </div>
    </div>

    <div>
      <h3 class="text-xs font-bold text-gray-800 uppercase tracking-wide mb-2">Precio (USD)</h3>
      <form class="flex items-center gap-1.5" @submit.prevent="applyPrice">
        <input v-model="min" type="number" min="0" inputmode="decimal" placeholder="Mín" aria-label="Precio mínimo"
          class="w-full min-w-0 text-xs border border-gray-200 rounded-xl px-2.5 py-2 outline-none focus:border-blue-400" />
        <span class="text-gray-300">–</span>
        <input v-model="max" type="number" min="0" inputmode="decimal" placeholder="Máx" aria-label="Precio máximo"
          class="w-full min-w-0 text-xs border border-gray-200 rounded-xl px-2.5 py-2 outline-none focus:border-blue-400" />
        <button type="submit" class="text-xs font-bold text-blue-600 px-2.5 py-2 rounded-xl hover:bg-blue-50">Aplicar</button>
      </form>
      <p v-if="priceError" class="text-[11px] text-red-500 mt-1">{{ priceError }}</p>
    </div>

    <div>
      <h3 class="text-xs font-bold text-gray-800 uppercase tracking-wide mb-2">Calificación mínima</h3>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="opt in ratingOptions" :key="opt.value" type="button"
          class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
          :class="filters.minRating === opt.value ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'"
          :aria-pressed="filters.minRating === opt.value"
          @click="$emit('change', { minRating: filters.minRating === opt.value ? '' : opt.value })"
        >★ {{ opt.label }}</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'

export interface ServiceFilterValues {
  priceMin: string
  priceMax: string
  modality: '' | 'IN_PERSON' | 'REMOTE'
  minRating: '' | '1' | '2' | '3' | '4' | '4.5'
}

const props = defineProps<{ filters: ServiceFilterValues }>()
const emit = defineEmits<{ change: [patch: Partial<ServiceFilterValues>] }>()

const modalityOptions = [
  { value: 'IN_PERSON' as const, label: 'Presencial' },
  { value: 'REMOTE' as const, label: 'Remoto' },
]
const ratingOptions = [
  { value: '4.5' as const, label: '4.5+' },
  { value: '4' as const, label: '4+' },
  { value: '3' as const, label: '3+' },
]

const min = ref(props.filters.priceMin)
const max = ref(props.filters.priceMax)
const priceError = ref('')
watch(() => [props.filters.priceMin, props.filters.priceMax], ([a, b]) => { min.value = a; max.value = b })

function applyPrice() {
  const lo = min.value === '' ? null : Number(min.value)
  const hi = max.value === '' ? null : Number(max.value)
  if ((lo !== null && (Number.isNaN(lo) || lo < 0)) || (hi !== null && (Number.isNaN(hi) || hi < 0))) {
    priceError.value = 'Ingresa montos válidos.'
    return
  }
  if (lo !== null && hi !== null && lo > hi) {
    priceError.value = 'El mínimo no puede superar al máximo.'
    return
  }
  priceError.value = ''
  emit('change', { priceMin: lo === null ? '' : String(lo), priceMax: hi === null ? '' : String(hi) })
}
</script>
