<template>
  <div class="card p-8 max-w-xl mx-auto text-center">
    <div class="mx-auto h-12 w-12 rounded-full bg-amber-50 flex items-center justify-center mb-4">
      <LockClosedIcon class="h-6 w-6 text-amber-600" />
    </div>
    <h2 class="text-lg font-semibold text-gray-900">{{ title }}</h2>
    <p class="text-sm text-gray-600 mt-2">{{ description }}</p>
    <div class="mt-6 flex flex-col sm:flex-row gap-2 justify-center">
      <NuxtLink v-if="code === 'MODULE_NOT_IN_PLAN'" to="/pricing" class="btn-primary text-sm">
        Ver planes
      </NuxtLink>
      <NuxtLink v-for="alt in alternatives" :key="alt.to" :to="alt.to" class="btn-secondary text-sm">
        {{ alt.label }}
      </NuxtLink>
      <NuxtLink to="/" class="btn-secondary text-sm">Ir al inicio</NuxtLink>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { LockClosedIcon } from '@heroicons/vue/24/outline'

// Estado "este módulo no aplica a tu negocio". Reemplaza el banner rojo con el
// texto técnico del servidor: explica el motivo y ofrece a dónde ir.
const props = defineProps<{
  code: 'MODULE_NOT_IN_PLAN' | 'MODULE_NOT_IN_CATEGORY' | 'COMMERCE_REQUIRED'
  moduleLabel: string
  alternatives?: { label: string; to: string }[]
}>()

const title = computed(() => `${props.moduleLabel} no está disponible`)

const description = computed(() => {
  switch (props.code) {
    case 'MODULE_NOT_IN_PLAN':
      return `${props.moduleLabel} no está incluido en tu plan actual. Mejóralo para activarlo.`
    case 'COMMERCE_REQUIRED':
      return `${props.moduleLabel} necesita un comercio registrado. Crea el tuyo para usarlo.`
    default:
      return `${props.moduleLabel} no aplica a tu tipo de negocio. Aquí no hay nada que configurar: usa las otras secciones que sí tienes.`
  }
})
</script>
