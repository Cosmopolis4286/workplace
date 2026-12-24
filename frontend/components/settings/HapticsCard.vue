<template>
  <div class="card-premium p-6" data-testid="haptics-card">
    <div class="flex items-start justify-between gap-4">
      <div class="flex items-center min-w-0">
        <div class="p-3 bg-gradient-to-br from-fuchsia-500 to-fuchsia-600 rounded-xl shadow-lg mr-3">
          <DevicePhoneMobileIcon class="h-6 w-6 text-white" />
        </div>
        <div class="min-w-0">
          <h3 class="text-xl font-bold text-gray-900">Vibración</h3>
          <p class="text-sm text-gray-500">
            Un toque suave al confirmar, al fallar algo, al agregar al carrito y al actualizar.
            <span v-if="!native" class="block mt-1 text-gray-400">Solo se siente en la app del teléfono.</span>
          </p>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        :aria-checked="enabled"
        aria-label="Vibración"
        class="relative inline-flex h-7 w-12 flex-shrink-0 items-center rounded-full transition-colors"
        :class="enabled ? 'bg-workplace-red' : 'bg-gray-300'"
        @click="toggle"
      >
        <span class="inline-block h-5 w-5 rounded-full bg-white shadow transition-transform" :class="enabled ? 'translate-x-6' : 'translate-x-1'" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Capacitor } from '@capacitor/core'
import { DevicePhoneMobileIcon } from '@heroicons/vue/24/outline'
import { haptic, isHapticsEnabled, setHapticsEnabled } from '~/utils/haptics'

const enabled = ref(true)
const native = ref(false)

onMounted(() => {
  enabled.value = isHapticsEnabled()
  native.value = Capacitor.isNativePlatform()
})

function toggle() {
  enabled.value = !enabled.value
  setHapticsEnabled(enabled.value)
  // Al encenderla se siente de inmediato, para saber cómo es.
  if (enabled.value) haptic('success')
}
</script>
