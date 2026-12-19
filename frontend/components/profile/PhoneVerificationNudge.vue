<template>
  <div
    v-if="visible"
    class="mb-5 flex flex-wrap items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm sm:flex-nowrap"
  >
    <div class="min-w-0 flex-1">
      <p class="font-semibold text-blue-900">Verifica tu teléfono</p>
      <p class="mt-0.5 text-blue-800">
        Tu tienda y tus respuestas mostrarán «Teléfono verificado» y los compradores confían más. Te mandamos un código por SMS y toma un minuto.
      </p>
    </div>
    <div class="flex flex-shrink-0 items-center gap-3">
      <NuxtLink to="/profile#phone-verification" class="text-xs font-semibold text-blue-800 underline underline-offset-2 whitespace-nowrap">
        Verificar →
      </NuxtLink>
      <button type="button" class="text-xs text-blue-600 hover:text-blue-900" @click="dismiss">Ahora no</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { shouldShowPhoneNudge } from '~/utils/phoneNudge'

const STORAGE_KEY = 'phone-nudge-dismissed-at'
const { user } = useAuth()
const { get } = useApi()
const visible = ref(false)

function readDismissed(): number | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? Number(raw) || null : null
  } catch {
    return null
  }
}

function dismiss() {
  visible.value = false
  try {
    localStorage.setItem(STORAGE_KEY, String(Date.now()))
  } catch {
    // Sin almacenamiento el aviso simplemente volverá en la próxima visita.
  }
}

onMounted(async () => {
  if (!user.value || user.value.phoneVerifiedAt) return
  try {
    const status = await get<{ available: boolean; verified: boolean }>('/auth/phone/status')
    visible.value = shouldShowPhoneNudge({ available: status.available, verified: status.verified, dismissedAt: readDismissed() })
  } catch {
    // Es un extra: si falla, no se muestra.
  }
})
</script>
