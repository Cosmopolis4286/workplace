<template>
  <AuthLayout
    title="Reclama tu cuenta"
    description="Un promotor registró tu negocio. Confirma tu teléfono y elige tu correo y contraseña para manejarlo tú."
    panel-variant="register"
  >
    <template #header-action>
      <NuxtLink to="/login" class="text-sm text-gray-500 hover:text-gray-700">Ya tengo cuenta</NuxtLink>
    </template>

    <!-- Paso 1: teléfono -->
    <form v-if="step === 'phone'" class="space-y-5" novalidate @submit.prevent="requestCode">
      <AuthInput
        id="phone"
        v-model="form.phone"
        type="tel"
        inputmode="tel"
        label="Teléfono del negocio"
        placeholder="0412 123 4567"
        autocomplete="tel"
        :error="errors.phone"
        required
      />
      <p class="text-xs text-gray-500">Te enviaremos un código por SMS al número con el que te registró el promotor.</p>
      <AuthButton type="submit" text="Enviarme el código" :loading="loading" variant="primary" />
    </form>

    <!-- Paso 2: código + credenciales -->
    <form v-else class="space-y-5" novalidate @submit.prevent="complete">
      <p class="text-sm text-gray-600">Si hay una cuenta por reclamar con ese teléfono, te llegó un código de 6 dígitos.</p>
      <AuthInput
        id="code"
        v-model="form.code"
        inputmode="numeric"
        label="Código de 6 dígitos"
        placeholder="123456"
        autocomplete="one-time-code"
        :error="errors.code"
        required
      />
      <AuthInput
        id="email"
        v-model="form.email"
        type="email"
        label="Tu correo"
        placeholder="tucorreo@ejemplo.com"
        autocomplete="email"
        :error="errors.email"
        required
      />
      <AuthInput
        id="password"
        v-model="form.password"
        type="password"
        label="Contraseña"
        hint="Mínimo 8 caracteres, con mayúsculas, minúsculas y números."
        autocomplete="new-password"
        show-password-toggle
        :error="errors.password"
        required
      />
      <label class="flex items-start gap-2 text-sm text-gray-600">
        <input v-model="form.acceptTerms" type="checkbox" class="mt-1" />
        <span>
          Acepto los <NuxtLink to="/terms" class="underline" target="_blank">Términos y Condiciones</NuxtLink> y la
          <NuxtLink to="/privacy" class="underline" target="_blank">Política de Privacidad</NuxtLink>.
        </span>
      </label>
      <p v-if="errors.terms" class="text-sm text-red-600">{{ errors.terms }}</p>
      <AuthButton type="submit" text="Reclamar mi cuenta" :loading="loading" variant="primary" />
      <button type="button" class="w-full text-sm text-gray-500 hover:text-gray-700" @click="step = 'phone'">
        Usar otro teléfono o pedir otro código
      </button>
    </form>
  </AuthLayout>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'auth' })

import { reactive, ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { useToast } from '~/composables/ui/useToast'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { isStrongPassword, isValidConsentCode } from '~/utils/promoter'

useHead({ title: 'Reclama tu cuenta — WorkPlace' })

const { post } = useApi()
const toast = useToast()
const step = ref<'phone' | 'details'>('phone')
const loading = ref(false)
const form = reactive({ phone: '', code: '', email: '', password: '', acceptTerms: false })
const errors = reactive({ phone: '', code: '', email: '', password: '', terms: '' })

async function requestCode() {
  errors.phone = form.phone.trim().length < 7 ? 'Escribe tu teléfono móvil' : ''
  if (errors.phone || loading.value) return
  loading.value = true
  try {
    await post('/promoters/claim/request', { phone: form.phone.trim() })
    step.value = 'details'
  } catch (err) {
    toast.error('No pudimos enviar el código', getApiErrorMessage(err, 'Revisa el número e inténtalo de nuevo'))
  } finally {
    loading.value = false
  }
}

async function complete() {
  errors.code = isValidConsentCode(form.code) ? '' : 'El código tiene 6 dígitos'
  errors.email = /^\S+@\S+\.\S+$/.test(form.email.trim()) ? '' : 'Escribe un correo válido'
  errors.password = isStrongPassword(form.password) ? '' : 'Mínimo 8 caracteres, con mayúsculas, minúsculas y números'
  errors.terms = form.acceptTerms ? '' : 'Debes aceptar los términos para continuar'
  if (errors.code || errors.email || errors.password || errors.terms || loading.value) return
  loading.value = true
  try {
    await post('/promoters/claim/complete', {
      phone: form.phone.trim(),
      code: form.code.trim(),
      email: form.email.trim(),
      password: form.password,
      acceptTerms: true,
    })
    toast.success('¡Cuenta reclamada!', 'Inicia sesión con tu correo y contraseña. Luego completa los datos de tu negocio en Mi tienda.')
    await navigateTo('/login')
  } catch (err) {
    toast.error('No pudimos reclamar la cuenta', getApiErrorMessage(err, 'Revisa los datos e inténtalo de nuevo'))
  } finally {
    loading.value = false
  }
}
</script>
