<template>
  <div class="space-y-4">

    <!-- Qué requiere atención ahora -->
    <div class="card p-5">
      <h3 class="text-sm font-semibold text-gray-700 mb-1">Qué sigue</h3>
      <p v-if="tasks.some((t) => t.tone === 'warn')" class="text-xs text-yellow-700 mb-3">Tienes algo que requiere tu respuesta.</p>
      <p v-else-if="tasks.length" class="text-xs text-gray-400 mb-3">Toca un grupo para ver esas solicitudes.</p>
      <ul v-if="tasks.length" class="space-y-2">
        <li v-for="t in tasks" :key="t.filter">
          <button
            type="button"
            class="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-gray-50"
            @click="emit('pick', t.filter)"
          >
            <span class="flex items-center gap-2 text-gray-600">
              <span class="h-2 w-2 flex-shrink-0 rounded-full" :class="t.tone === 'warn' ? 'bg-yellow-400' : 'bg-gray-300'" aria-hidden="true" />
              {{ t.label }}
            </span>
            <span
              class="min-w-[1.5rem] rounded-full px-2 py-0.5 text-center text-xs font-bold"
              :class="t.tone === 'warn' ? 'bg-yellow-100 text-yellow-800' : 'bg-gray-100 text-gray-700'"
            >{{ t.count }}</span>
          </button>
        </li>
      </ul>
      <p v-else class="text-sm text-gray-500">Todo al día. No hay nada pendiente por ahora.</p>
    </div>

    <!-- Info vista cliente -->
    <div v-if="viewAs === 'client'" class="card p-5 border-l-4 border-l-blue-400">
      <div class="flex items-center gap-2 mb-1">
        <InformationCircleIcon class="h-4 w-4 text-blue-500" />
        <p class="text-sm font-semibold text-gray-700">Solicitudes enviadas</p>
      </div>
      <p class="text-xs text-gray-500 mt-1">
        El proveedor se pondrá en contacto contigo para coordinar los detalles del servicio.
      </p>
    </div>

  </div>
</template>

<script setup lang="ts">
import { InformationCircleIcon } from '@heroicons/vue/24/outline'

const emit = defineEmits<{ pick: [filter: string] }>()

defineProps<{
  tasks: { filter: string; label: string; count: number; tone: 'warn' | 'info' }[]
  isNormal: boolean
  viewAs: 'provider' | 'client'
}>()
</script>
