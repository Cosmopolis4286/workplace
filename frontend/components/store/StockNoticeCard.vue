<template>
  <section class="card-premium p-5">
    <h2 class="text-lg font-bold text-gray-900">Avisa que llegó mercancía</h2>
    <p class="mb-3 mt-1 text-sm text-gray-500">
      «Llegaron cilindros de gas», «hay pollo fresco». Les llega a quienes te siguen
      <template v-if="followers !== null">({{ followers }})</template>. Máximo {{ perDay }} avisos cada 24 horas.
    </p>

    <form class="space-y-2" @submit.prevent="send">
      <textarea
        v-model="text"
        rows="2"
        maxlength="140"
        placeholder="Escribe el aviso…"
        class="w-full resize-none rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-200"
      />
      <div class="flex items-center justify-between gap-3">
        <span class="text-xs text-gray-400">{{ text.length }}/140</span>
        <button type="submit" class="btn-primary !py-2 text-sm" :disabled="!canSend || sending">
          {{ sending ? 'Enviando…' : 'Avisar a mis seguidores' }}
        </button>
      </div>
    </form>
    <p v-if="error" class="mt-2 text-xs text-red-600">{{ error }}</p>

    <ul v-if="notices.length" class="mt-4 divide-y divide-gray-100">
      <li v-for="n in notices" :key="n.id" class="py-2">
        <p class="text-sm text-gray-800">{{ n.text }}</p>
        <p class="text-xs text-gray-400">{{ noticeMeta(n) }}</p>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { isValidStockNotice, noticeMeta, type StockNotice } from '~/utils/stockNotice'

const api = useApi()
const toast = useToast()

const text = ref('')
const notices = ref<StockNotice[]>([])
const followers = ref<number | null>(null)
const perDay = ref(3)
const sending = ref(false)
const error = ref('')

const canSend = computed(() => isValidStockNotice(text.value))

async function load() {
  try {
    const res = await api.get<{ data: StockNotice[]; meta: { followers: number; perDay: number } }>('/catalog/stock-notices/mine')
    notices.value = res.data
    followers.value = res.meta.followers
    perDay.value = res.meta.perDay
  } catch {
    // La lista es un extra: si falla, se puede enviar igual.
  }
}

async function send() {
  if (!canSend.value) return
  sending.value = true
  error.value = ''
  try {
    await api.post('/catalog/stock-notices', { text: text.value })
    toast.success('Aviso enviado')
    text.value = ''
    await load()
  } catch (e: unknown) {
    error.value = getApiErrorMessage(e, 'No se pudo enviar el aviso')
  } finally {
    sending.value = false
  }
}

onMounted(load)
</script>
