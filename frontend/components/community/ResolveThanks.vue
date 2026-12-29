<template>
  <div class="rounded-2xl border border-green-100 bg-green-50/60 p-4" role="group" aria-labelledby="gracias-titulo">
    <h3 id="gracias-titulo" class="text-sm font-bold text-gray-900">¿Quién te ayudó?</h3>
    <p class="mt-0.5 text-xs text-gray-600">Marca las respuestas que te sirvieron: les suma «me ayudó» y les avisamos que les diste las gracias.</p>

    <ul class="mt-3 space-y-2">
      <li v-for="c in comments" :key="c.id">
        <label class="flex cursor-pointer items-start gap-2 rounded-xl bg-white px-3 py-2 text-sm shadow-sm">
          <input v-model="picked" type="checkbox" :value="c.id" :disabled="!picked.includes(c.id) && picked.length >= MAX" class="mt-1 h-4 w-4 rounded border-gray-300" />
          <span class="min-w-0">
            <span class="font-semibold text-gray-900">{{ c.authorName }}</span>
            <span class="block truncate text-gray-600">{{ c.body }}</span>
          </span>
        </label>
      </li>
    </ul>

    <div class="mt-3 flex flex-wrap gap-2">
      <button type="button" class="rounded-xl bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50" :disabled="busy" @click="$emit('done', picked)">
        {{ picked.length ? `Cerrar y agradecer (${picked.length})` : 'Cerrar sin agradecer' }}
      </button>
      <button type="button" class="rounded-xl px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-white" :disabled="busy" @click="$emit('cancel')">Cancelar</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'

defineProps<{ comments: { id: string; authorName: string; body: string }[]; busy?: boolean }>()
defineEmits<{ done: [ids: string[]]; cancel: [] }>()

/** Tope del servidor por cierre. */
const MAX = 5
const picked = ref<string[]>([])
</script>
