<template>
  <div
    v-if="visible"
    class="mx-4 mt-3 rounded-xl border px-3 py-2.5 text-sm flex items-center gap-3"
    :class="status === 'required'
      ? 'bg-red-50 border-red-200 text-red-900'
      : 'bg-blue-50 border-blue-200 text-blue-900'"
    role="status"
    aria-live="polite"
  >
    <ArrowDownTrayIcon class="h-5 w-5 flex-shrink-0" />
    <p class="flex-1 min-w-0">
      <template v-if="status === 'required'">
        Esta versión de la app ya no es compatible. Actualiza para seguir usándola.
      </template>
      <template v-else>
        Hay una versión nueva de la app<template v-if="latestName"> ({{ latestName }})</template>.
      </template>
    </p>
    <button
      type="button"
      class="flex-shrink-0 rounded-lg bg-workplace-red px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700"
      @click="openDownload"
    >
      Actualizar
    </button>
    <button
      v-if="status !== 'required'"
      type="button"
      class="flex-shrink-0 rounded-md p-1 hover:bg-black/5"
      aria-label="Descartar aviso"
      @click="dismiss"
    >
      <XMarkIcon class="h-4 w-4" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { ArrowDownTrayIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import { useAppUpdate } from '~/composables/core/useAppUpdate'

// Aviso de «versión nueva» de la APK (ver utils/appUpdate.ts). Solo aparece
// dentro de la app Android cuando el SUPERADMIN publicó una versión más nueva.
const { status, visible, latestName, check, dismiss, openDownload } = useAppUpdate()

onMounted(check)
</script>
