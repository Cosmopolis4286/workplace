<template>
  <NuxtLayout :name="layout">
    <div class="max-w-xl mx-auto px-4 py-6">
      <div v-if="loading" class="card-premium p-6 animate-pulse space-y-3">
        <div class="h-6 bg-gray-200 rounded w-2/3" />
        <div class="h-4 bg-gray-200 rounded w-1/3" />
        <div class="h-24 bg-gray-200 rounded" />
      </div>

      <div v-else-if="!quote" class="card-premium p-10 text-center">
        <div class="text-5xl mb-3">🧾</div>
        <h2 class="text-xl font-bold text-gray-800 mb-1">Presupuesto no disponible</h2>
        <p class="text-gray-500 text-sm">El enlace no es correcto o ya no existe. Pídele a quien te lo envió que te lo mande de nuevo.</p>
      </div>

      <article v-else class="card-premium p-6 space-y-5">
        <header>
          <p class="text-xs font-semibold text-gray-400 uppercase">Presupuesto de {{ quote.from }}</p>
          <h1 class="text-xl font-bold text-gray-900 mt-0.5">{{ quote.title }}</h1>
          <p v-if="quote.clientName" class="text-sm text-gray-500">Para {{ quote.clientName }}</p>
        </header>

        <table class="w-full text-sm">
          <thead>
            <tr class="text-left text-xs text-gray-400 border-b">
              <th class="py-1.5 font-medium">Concepto</th>
              <th class="py-1.5 font-medium text-right">Cant.</th>
              <th class="py-1.5 font-medium text-right">Precio</th>
              <th class="py-1.5 font-medium text-right">Importe</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(i, n) in quote.items" :key="n" class="border-b border-gray-50">
              <td class="py-2 text-gray-800">{{ i.name }}</td>
              <td class="py-2 text-right text-gray-500">{{ i.quantity }}</td>
              <td class="py-2 text-right text-gray-500">{{ usd(i.unitPrice) }}</td>
              <td class="py-2 text-right text-gray-800">{{ usd(Math.round(i.quantity * i.unitPrice * 100) / 100) }}</td>
            </tr>
          </tbody>
        </table>

        <div class="flex justify-between items-baseline">
          <span class="text-sm font-semibold text-gray-600">Total</span>
          <span class="text-2xl font-bold text-gray-900">{{ usd(quote.total) }}</span>
        </div>
        <p v-if="quote.note" class="text-sm text-gray-600 bg-gray-50 rounded-lg p-3 whitespace-pre-line">{{ quote.note }}</p>

        <!-- Ya respondido o vencido -->
        <div v-if="quote.status !== 'PENDING'" class="rounded-xl p-4 text-sm" :class="statusClass">
          <p class="font-semibold">{{ statusText }}</p>
          <p v-if="quote.status === 'EXPIRED'" class="mt-0.5">Pídele a {{ quote.from }} uno nuevo si todavía te interesa.</p>
        </div>

        <!-- Responder -->
        <form v-else class="space-y-3" @submit.prevent>
          <p class="text-xs text-gray-500">
            Vale hasta el {{ validUntilLabel }}. Aceptar es una confirmación: el pago y la entrega los acuerdas directamente con {{ quote.from }}.
          </p>
          <label class="block text-xs font-semibold text-gray-600">
            <span class="block mb-1">Tu nombre</span>
            <input v-model="name" class="input-field" maxlength="80" placeholder="Ej. Luis Pérez" autocomplete="name">
          </label>
          <label class="block text-xs font-semibold text-gray-600">
            <span class="block mb-1">Comentario <span class="font-normal text-gray-400">(opcional)</span></span>
            <input v-model="note" class="input-field" maxlength="300" placeholder="Ej. Puede ser el lunes">
          </label>
          <p v-if="error" class="text-sm text-red-600">{{ error }}</p>
          <div class="flex gap-2">
            <button type="button" class="btn-primary flex-1" :disabled="!canSend" @click="respond(true)">
              {{ sending === 'accept' ? 'Enviando…' : 'Aceptar presupuesto' }}
            </button>
            <button type="button" class="btn-secondary" :disabled="!canSend" @click="respond(false)">
              {{ sending === 'reject' ? 'Enviando…' : 'Rechazar' }}
            </button>
          </div>
        </form>
      </article>
    </div>
  </NuxtLayout>
</template>

<script setup lang="ts">
definePageMeta({ layout: false })

import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useApi } from '~/composables/core/useApi'
import { useAuth } from '~/composables/auth/useAuth'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { STATUS_LABEL, type PublicQuote } from '~/utils/quotes'

const route = useRoute()
const { get, post } = useApi()
const { isAuthenticated } = useAuth()

const layout = computed(() => (isAuthenticated.value ? 'default' : 'public'))
const token = computed(() => encodeURIComponent(String(route.params.token)))

const quote = ref<PublicQuote | null>(null)
const loading = ref(true)
const name = ref('')
const note = ref('')
const error = ref<string | null>(null)
const sending = ref<'accept' | 'reject' | null>(null)

const usd = (n: number) => '$' + n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const validUntilLabel = computed(() =>
  quote.value ? new Date(quote.value.validUntil).toLocaleDateString('es-VE', { day: 'numeric', month: 'long' }) : '',
)
const canSend = computed(() => name.value.trim().length > 1 && !sending.value)
const statusText = computed(() => (quote.value ? STATUS_LABEL[quote.value.status] : ''))
const statusClass = computed(() => {
  switch (quote.value?.status) {
    case 'ACCEPTED': return 'bg-green-50 text-green-800'
    case 'REJECTED': return 'bg-red-50 text-red-800'
    default: return 'bg-gray-100 text-gray-700'
  }
})

async function respond(accept: boolean) {
  if (!canSend.value) return
  sending.value = accept ? 'accept' : 'reject'
  error.value = null
  try {
    await post(`/public/quotes/${token.value}/respond`, { accept, name: name.value.trim(), note: note.value.trim() || undefined })
    quote.value = await get<PublicQuote>(`/public/quotes/${token.value}`)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo enviar tu respuesta')
  } finally {
    sending.value = null
  }
}

onMounted(async () => {
  try {
    quote.value = await get<PublicQuote>(`/public/quotes/${token.value}`)
  } catch {
    quote.value = null
  } finally {
    loading.value = false
  }
})

useHead({ title: () => (quote.value ? `Presupuesto de ${quote.value.from} · WorkPlace` : 'Presupuesto · WorkPlace'), meta: [{ name: 'robots', content: 'noindex' }] })
</script>
