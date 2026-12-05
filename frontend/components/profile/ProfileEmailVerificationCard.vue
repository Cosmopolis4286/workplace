<template>
  <div class="card-premium p-6">
    <div class="flex items-center mb-4">
      <div
        class="p-3 rounded-xl shadow-lg mr-3 bg-gradient-to-br"
        :class="verified ? 'from-green-500 to-green-600' : 'from-amber-500 to-amber-600'"
      >
        <component :is="verified ? CheckBadgeIcon : EnvelopeIcon" class="h-6 w-6 text-white" />
      </div>
      <div class="min-w-0">
        <h3 class="text-xl font-bold text-gray-900">Correo electrónico</h3>
        <p class="truncate text-sm text-gray-500">{{ user?.email }}</p>
      </div>
    </div>

    <div v-if="verified" class="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
      <CheckBadgeIcon class="h-5 w-5 flex-shrink-0" />
      Correo verificado.
    </div>

    <template v-else>
      <p class="text-sm text-gray-600">
        Verifica tu correo para recibir avisos, recuperar tu cuenta y poder aceptar invitaciones (por ejemplo, de repartidor).
        Te enviamos un enlace: ábrelo desde este mismo correo.
      </p>
      <p v-if="sentTo" class="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800" role="status">
        Enviamos el enlace a <strong>{{ sentTo }}</strong>. Si no lo ves, revisa la carpeta de spam. Vence en 24 horas.
      </p>
      <div class="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" class="btn-primary" :disabled="busy || cooldown > 0" @click="resend">
          {{ busy ? 'Enviando…' : cooldown > 0 ? `Reenviar en ${cooldown} s` : sentTo ? 'Reenviar enlace' : 'Enviar enlace de verificación' }}
        </button>
        <button v-if="sentTo" type="button" class="text-sm font-semibold text-workplace-red hover:underline disabled:opacity-60" :disabled="checking" @click="recheck">
          {{ checking ? 'Comprobando…' : 'Ya lo verifiqué' }}
        </button>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { CheckBadgeIcon, EnvelopeIcon } from '@heroicons/vue/24/outline'
import { useApi } from '~/composables/core/useApi'
import { useAuth } from '~/composables/auth/useAuth'

const emit = defineEmits<{ success: [message: string]; error: [message: unknown] }>()
const { post } = useApi()
const { user, fetchProfile } = useAuth()

const verified = computed(() => Boolean(user.value?.emailVerified))
const busy = ref(false)
const checking = ref(false)
const sentTo = ref('')
const cooldown = ref(0)
let timer: ReturnType<typeof setInterval> | null = null

// El backend limita a 3 envíos por minuto; el contador evita pegarle de más.
function startCooldown(seconds = 60) {
  cooldown.value = seconds
  if (timer) clearInterval(timer)
  timer = setInterval(() => {
    cooldown.value -= 1
    if (cooldown.value <= 0 && timer) { clearInterval(timer); timer = null }
  }, 1000)
}
onBeforeUnmount(() => { if (timer) clearInterval(timer) })

async function resend() {
  busy.value = true
  try {
    await post('/auth/send-verification', {})
    sentTo.value = user.value?.email ?? ''
    startCooldown()
    emit('success', 'Te enviamos el enlace de verificación')
  } catch (e) {
    emit('error', e)
  } finally {
    busy.value = false
  }
}

// Tras abrir el enlace (en otra pestaña o el celular) la sesión no se entera sola.
async function recheck() {
  checking.value = true
  try {
    await fetchProfile()
    if (user.value?.emailVerified) emit('success', 'Correo verificado')
    else emit('error', new Error('Todavía no figura como verificado. Abre el enlace del correo y vuelve a intentarlo.'))
  } catch (e) {
    emit('error', e)
  } finally {
    checking.value = false
  }
}
</script>
