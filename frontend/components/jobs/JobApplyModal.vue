<template>
  <Teleport to="body">
    <div v-if="modelValue && job" class="fixed inset-0 z-[300] flex items-center justify-center p-4">
      <div class="absolute inset-0 bg-black/50 backdrop-blur-sm" @click="close" />
      <form class="relative bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 space-y-4" @submit.prevent="submit">
        <div>
          <h3 class="font-black text-gray-900 text-lg">Postularme</h3>
          <p class="text-sm text-gray-500 mt-1">
            <strong class="text-gray-700">{{ job.title }}</strong> · {{ job.employer.firstName }} {{ job.employer.lastName }}
          </p>
        </div>

        <div>
          <label for="apply-letter" class="block text-xs font-semibold text-gray-700 mb-1.5">
            Cuéntale por qué eres buena opción <span class="font-normal text-gray-400">(opcional)</span>
          </label>
          <textarea
            id="apply-letter"
            v-model="coverLetter"
            rows="5"
            maxlength="3000"
            placeholder="Tu experiencia, disponibilidad, cuándo podrías empezar…"
            class="input-field w-full resize-none"
          />
          <p class="text-[11px] text-gray-400 text-right mt-0.5">{{ coverLetter.length }}/3000</p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label for="apply-phone" class="block text-xs font-semibold text-gray-700 mb-1.5">Teléfono</label>
            <input id="apply-phone" v-model="phone" type="tel" inputmode="tel" maxlength="30" placeholder="0414 1234567" class="input-field w-full">
          </div>
          <div>
            <label for="apply-email" class="block text-xs font-semibold text-gray-700 mb-1.5">Correo</label>
            <input id="apply-email" v-model="email" type="email" maxlength="150" placeholder="tu@correo.com" class="input-field w-full">
          </div>
        </div>
        <p class="rounded-xl bg-emerald-50 border border-emerald-100 px-3 py-2 text-xs text-emerald-800">
          El empleador verá tu nombre, tu perfil y el contacto que dejes aquí (indica al menos uno). Nadie más lo ve.
        </p>

        <div v-if="error" class="rounded-xl bg-red-50 border border-red-100 px-3 py-2 text-xs text-red-700">
          {{ error }}
          <NuxtLink v-if="needsVerification" to="/verification" class="ml-1 underline font-semibold">Verificar mi identidad</NuxtLink>
        </div>

        <div class="flex gap-3 pt-1">
          <button type="button" class="flex-1 btn-secondary" :disabled="submitting" @click="close">Cancelar</button>
          <button type="submit" class="flex-1 btn-primary" :disabled="submitting || !hasContact">
            {{ submitting ? 'Enviando…' : 'Enviar postulación' }}
          </button>
        </div>
      </form>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Job } from '~/composables/jobs/useJobs'
import { ApiError } from '~/composables/core/useApi'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'

const props = defineProps<{ modelValue: boolean; job: Job | null }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean]; applied: [jobId: string] }>()

const { user } = useAuth()
const { applyToJob } = useJobApplications()

const coverLetter = ref('')
const phone = ref('')
const email = ref('')
const error = ref('')
const needsVerification = ref(false)
const submitting = ref(false)

const hasContact = computed(() => phone.value.trim().length >= 7 || /.+@.+\..+/.test(email.value.trim()))

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    coverLetter.value = ''
    // El contacto de la cuenta como punto de partida; se puede cambiar.
    phone.value = user.value?.phone ?? ''
    email.value = user.value?.email ?? ''
    error.value = ''
    needsVerification.value = false
  },
  { immediate: true },
)

function close() {
  if (!submitting.value) emit('update:modelValue', false)
}

async function submit() {
  if (!props.job || !hasContact.value) return
  submitting.value = true
  error.value = ''
  needsVerification.value = false
  try {
    await applyToJob({
      jobId: props.job.id,
      ...(coverLetter.value.trim() ? { coverLetter: coverLetter.value.trim() } : {}),
      ...(phone.value.trim() ? { phone: phone.value.trim() } : {}),
      ...(email.value.trim() ? { email: email.value.trim() } : {}),
    })
    emit('applied', props.job.id)
    emit('update:modelValue', false)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo enviar la postulación')
    // La política de identidad puede exigir KYC para postularse.
    needsVerification.value = e instanceof ApiError && e.status === 403 && /identidad|verific/i.test(error.value)
  } finally {
    submitting.value = false
  }
}
</script>
