<template>
  <header class="bg-white/95 backdrop-blur-lg shadow-sm border-b border-gray-200 sticky top-0 z-40">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="flex justify-between items-center h-16 gap-3">
        <NuxtLink to="/" class="flex items-center group min-w-0">
          <div class="h-10 w-10 flex-shrink-0 rounded-xl bg-gradient-to-br from-workplace-red to-red-700 flex items-center justify-center shadow-lg">
            <span class="text-white font-black text-lg">i</span>
          </div>
          <span class="ml-3 text-xl font-black bg-gradient-to-r from-workplace-red to-red-600 bg-clip-text text-transparent truncate">WorkPlace</span>
        </NuxtLink>

        <div class="flex items-center gap-1 sm:gap-3">
          <HeaderCartButton />
          <NuxtLink
            :to="loginTo"
            class="px-3 sm:px-4 py-2 text-sm font-semibold text-gray-700 hover:text-workplace-red transition-colors duration-200"
          >
            Iniciar sesión
          </NuxtLink>
          <NuxtLink
            to="/register"
            class="px-3 sm:px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-workplace-red to-red-600 rounded-xl shadow hover:shadow-md hover:from-red-600 hover:to-red-700 transition-all duration-200"
          >
            Registrarse
          </NuxtLink>
        </div>
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

// Barra mínima para quien llega sin sesión a una página pública con el layout
// del backoffice (hoy: /search). Tras entrar vuelve a la misma búsqueda.
const route = useRoute()
const loginTo = computed(() => `/login?redirect=${encodeURIComponent(route.fullPath)}`)
</script>
