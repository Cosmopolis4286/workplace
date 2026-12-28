<template>
  <div class="bg-white border-b border-gray-100">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-2 overflow-x-auto" role="tablist" aria-label="Ramo del negocio">
      <button
        v-for="opt in options"
        :key="opt.value || 'all'"
        role="tab"
        :aria-selected="modelValue === opt.value"
        class="flex items-center gap-2 px-4 py-2 min-h-[44px] sm:min-h-0 rounded-xl text-sm font-bold whitespace-nowrap border transition-colors"
        :class="modelValue === opt.value
          ? 'bg-red-600 border-red-600 text-white shadow-sm'
          : 'bg-white border-gray-200 text-gray-600 hover:border-red-200 hover:text-red-600'"
        @click="$emit('update:modelValue', opt.value)"
      >
        <span aria-hidden="true">{{ opt.emoji }}</span>
        <span>{{ opt.label }}</span>
        <span
          v-if="countFor(opt.value) !== null"
          class="text-xs font-semibold px-1.5 py-0.5 rounded-full"
          :class="modelValue === opt.value ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-500'"
        >{{ countFor(opt.value) }}</span>
      </button>
      <!-- Filtros rápidos al final de la misma fila (ej. «Abierto ahora») -->
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { sectorOptions, type CommerceSector, type SectorCounts } from '~/utils/commerceSectors'

const props = defineProps<{
  modelValue: CommerceSector | ''
  counts: SectorCounts | null
}>()

defineEmits<{ 'update:modelValue': [value: CommerceSector | ''] }>()

const options = computed(() => sectorOptions(props.counts, props.modelValue))
function countFor(value: CommerceSector | ''): number | null {
  if (!props.counts) return null
  return value === '' ? props.counts.all : props.counts[value]
}
</script>
