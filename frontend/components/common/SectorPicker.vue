<template>
  <fieldset>
    <legend class="block text-xs font-semibold text-gray-700 mb-1.5">
      {{ label }}<span v-if="required" class="text-red-500"> *</span>
    </legend>
    <div class="grid grid-cols-2 gap-2" role="radiogroup" :aria-label="label">
      <button
        v-for="s in COMMERCE_SECTORS"
        :key="s.value"
        type="button"
        role="radio"
        :aria-checked="modelValue === s.value"
        class="flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-semibold transition-colors"
        :class="modelValue === s.value
          ? 'border-red-600 bg-red-50 text-red-700'
          : 'border-gray-200 bg-white text-gray-700 hover:border-red-200'"
        @click="$emit('update:modelValue', s.value)"
      >
        <span aria-hidden="true">{{ s.emoji }}</span>
        <span class="leading-tight">{{ s.label }}</span>
      </button>
    </div>
    <p class="mt-1.5 text-xs text-gray-400">
      {{ sectorMeta(modelValue)?.hint ?? 'Decide en qué grupo te encuentran los clientes al buscar.' }}
    </p>
  </fieldset>
</template>

<script setup lang="ts">
import { COMMERCE_SECTORS, sectorMeta, type CommerceSector } from '~/utils/commerceSectors'

withDefaults(defineProps<{
  modelValue: CommerceSector | ''
  label?: string
  required?: boolean
}>(), { label: 'Ramo de tu negocio', required: false })

defineEmits<{ 'update:modelValue': [value: CommerceSector] }>()
</script>
