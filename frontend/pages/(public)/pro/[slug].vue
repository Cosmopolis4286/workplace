<template>
  <div class="max-w-4xl mx-auto px-4 py-6">
    <div v-if="loading" class="card-premium p-6 animate-pulse flex gap-6">
      <div class="h-28 w-28 rounded-full bg-gray-200 flex-shrink-0" />
      <div class="flex-1 space-y-3 pt-2">
        <div class="h-6 bg-gray-200 rounded w-40" />
        <div class="h-4 bg-gray-200 rounded w-24" />
      </div>
    </div>

    <div v-else class="card-premium p-12 text-center">
      <div class="text-5xl mb-4">😕</div>
      <h2 class="text-2xl font-bold text-gray-800 mb-2">Perfil no encontrado</h2>
      <p class="text-gray-500 mb-6">Este perfil no existe o el link ya no está disponible.</p>
      <NuxtLink to="/" class="inline-flex items-center gap-2 px-5 py-2.5 bg-workplace-red text-white rounded-xl font-semibold">
        Volver al inicio
      </NuxtLink>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useApi } from '~/composables/core/useApi'

// LEGADO. El perfil tiene una sola dirección: /p/:username. Las direcciones
// /pro/:slug ya no se pueden crear ni cambiar; esta página solo hace que los
// enlaces antiguos ya compartidos (redes, QR) lleven al perfil.
definePageMeta({ layout: false })

const route = useRoute()
const { get } = useApi()
const loading = ref(true)

onMounted(async () => {
  try {
    const profile = await get<{ username?: string }>(`/profiles/pro/${encodeURIComponent(String(route.params.slug ?? ''))}`)
    if (profile.username) {
      await navigateTo(`/p/${profile.username}`, { replace: true })
      return
    }
  } catch {
    // Slug inexistente: se muestra "Perfil no encontrado".
  }
  loading.value = false
})
</script>
