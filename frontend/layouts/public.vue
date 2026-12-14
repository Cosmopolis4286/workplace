<template>
  <div class="min-h-screen bg-gradient-to-br from-gray-50 via-white to-red-50">
    <!-- Header público -->
    <header class="bg-white/95 backdrop-blur-lg shadow-sm border-b border-gray-200 sticky top-0 z-40">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div class="flex justify-between items-center h-16">
          <!-- Logo -->
          <NuxtLink to="/" class="flex items-center group">
            <div class="relative">
              <div class="absolute inset-0 bg-gradient-to-r from-workplace-red to-red-600 rounded-xl blur opacity-30 group-hover:opacity-50 transition-opacity duration-300" />
              <div class="relative h-10 w-10 rounded-xl bg-gradient-to-br from-workplace-red to-red-700 flex items-center justify-center shadow-lg transform group-hover:scale-110 transition-transform duration-300">
                <span class="text-white font-black text-lg">i</span>
              </div>
            </div>
            <div class="ml-2 sm:ml-3">
              <span class="text-lg sm:text-2xl font-black bg-gradient-to-r from-workplace-red to-red-600 bg-clip-text text-transparent">WorkPlace</span>
              <span class="hidden sm:inline text-xl font-bold text-gray-700 ml-1">Manager</span>
            </div>
          </NuxtLink>

          <!-- Acciones -->
          <div class="flex items-center gap-1 sm:gap-3">
            <NuxtLink
              to="/explorar"
              class="hidden sm:flex items-center gap-1.5 px-2 sm:px-3 py-2 text-xs sm:text-sm whitespace-nowrap font-semibold text-gray-700 hover:text-workplace-red transition-colors duration-200"
            >
              Explorar
            </NuxtLink>
            <NuxtLink
              to="/download"
              class="hidden sm:flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-gray-700 hover:text-workplace-red transition-colors duration-200"
            >
              <DevicePhoneMobileIcon class="w-4 h-4" />
              {{ t('landing.nav.downloadApp') }}
            </NuxtLink>
            <template v-if="isAuthenticated">
              <NuxtLink
                to="/dashboard"
                class="px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-workplace-red to-red-600 rounded-xl shadow hover:shadow-md hover:from-red-600 hover:to-red-700 transition-all duration-200"
              >
                Ir a mi cuenta
              </NuxtLink>
            </template>
            <template v-else>
              <NuxtLink
                to="/login"
                class="px-2 sm:px-4 py-2 text-xs sm:text-sm whitespace-nowrap font-semibold text-gray-700 hover:text-workplace-red transition-colors duration-200"
              >
                Iniciar sesión
              </NuxtLink>
              <NuxtLink
                to="/register"
                class="px-3 sm:px-4 py-2 text-xs sm:text-sm whitespace-nowrap font-semibold text-white bg-gradient-to-r from-workplace-red to-red-600 rounded-xl shadow hover:shadow-md hover:from-red-600 hover:to-red-700 transition-all duration-200"
              >
                Registrarse
              </NuxtLink>
            </template>
          </div>
        </div>
      </div>
    </header>

    <main>
      <slot />
    </main>

    <AppFooter />
  </div>
</template>

<script setup lang="ts">
import { DevicePhoneMobileIcon } from '@heroicons/vue/24/outline'

const { t } = useI18n()
const { isAuthenticated, ensureSessionVerified } = useAuth()

// Layout público: la sesión cacheada podría estar caducada (token expirado).
// Confirmamos contra el servidor antes de decidir qué CTA mostrar, en vez de
// confiar ciegamente en localStorage como ya hace el middleware de rutas.
await ensureSessionVerified()
</script>
