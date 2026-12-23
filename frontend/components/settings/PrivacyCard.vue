<template>
  <div class="space-y-6" data-testid="privacy">
    <div class="card-premium p-6">
      <div class="flex items-center mb-5">
        <div class="p-3 bg-gradient-to-br from-sky-500 to-sky-600 rounded-xl shadow-lg mr-3">
          <EyeIcon class="h-6 w-6 text-white" />
        </div>
        <div>
          <h3 class="text-xl font-bold text-gray-900">Lo que otros ven de ti</h3>
          <p class="text-sm text-gray-500">Así te ve quien visita tu perfil o tu tienda</p>
        </div>
      </div>

      <ul class="divide-y divide-gray-100">
        <li v-for="row in rows" :key="row.id" class="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
          <div class="min-w-0">
            <p class="text-sm font-semibold text-gray-900">{{ row.label }}</p>
            <p class="text-sm flex items-center gap-1.5" :class="row.visible === false ? 'text-gray-500' : 'text-gray-700'">
              <span
                v-if="row.visible !== null"
                class="inline-block h-2 w-2 rounded-full flex-shrink-0"
                :class="row.visible ? 'bg-green-500' : 'bg-gray-300'"
                aria-hidden="true"
              />
              <span class="truncate">{{ row.value }}</span>
            </p>
            <p v-if="row.note" class="text-xs text-gray-500 mt-0.5">{{ row.note }}</p>
          </div>
          <NuxtLink
            v-if="row.action"
            :to="row.action.to"
            class="flex-shrink-0 text-xs font-bold text-workplace-red hover:underline whitespace-nowrap"
          >
            {{ row.action.label }}
          </NuxtLink>
        </li>
      </ul>
    </div>

    <div class="card-premium p-6">
      <div class="flex items-center mb-5">
        <div class="p-3 bg-gradient-to-br from-violet-500 to-violet-600 rounded-xl shadow-lg mr-3">
          <DocumentTextIcon class="h-6 w-6 text-white" />
        </div>
        <h3 class="text-xl font-bold text-gray-900">Tus datos y tus derechos</h3>
      </div>
      <ul class="space-y-2 text-sm">
        <li>
          <NuxtLink to="/privacy" class="font-semibold text-workplace-red hover:underline">Política de privacidad</NuxtLink>
          <span class="text-gray-500"> — qué datos guardamos y para qué.</span>
        </li>
        <li>
          <NuxtLink to="/terms" class="font-semibold text-workplace-red hover:underline">Términos y condiciones</NuxtLink>
          <span class="text-gray-500"> — las reglas de uso de la plataforma.</span>
        </li>
        <li>
          <NuxtLink to="/profile?seccion=riesgo" class="font-semibold text-red-600 hover:underline">Eliminar mi cuenta</NuxtLink>
          <span class="text-gray-500"> — borra tu cuenta y tus datos personales.</span>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { DocumentTextIcon, EyeIcon } from '@heroicons/vue/24/outline'
import { useApi } from '~/composables/core/useApi'
import { buildPrivacyRows } from '~/utils/privacySummary'

const props = defineProps<{
  user: { firstName?: string; lastName?: string; avatar?: string | null; username?: string | null } | null
  /** Datos de la tienda propia, si hay. */
  store?: { isPublic?: boolean; showPublicContact?: boolean } | null
}>()

const { get } = useApi()

// Ajuste global del administrador: si apagó el contacto público, ninguna
// tienda lo muestra aunque su dueño lo permita.
const globalPublicContact = ref(true)
onMounted(async () => {
  try {
    const settings = await get<Record<string, unknown>>('/platform-settings/public')
    globalPublicContact.value = settings?.['store.publicContact'] !== false
  } catch {
    // Sin respuesta se asume el valor por defecto (visible).
  }
})

const rows = computed(() =>
  buildPrivacyRows({
    firstName: props.user?.firstName,
    lastName: props.user?.lastName,
    avatar: props.user?.avatar,
    username: props.user?.username,
    store: props.store ?? null,
    globalPublicContact: globalPublicContact.value,
  }),
)
</script>
