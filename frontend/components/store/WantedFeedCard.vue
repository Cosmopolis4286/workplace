<template>
  <section v-if="eligible" class="card-premium p-5">
    <h2 class="text-lg font-bold text-gray-900">Lo que buscan en tu zona</h2>
    <p class="mb-3 mt-1 text-sm text-gray-500">Vecinos de tu municipio que necesitan algo. Si lo tienes o lo ofreces, avísales.</p>

    <p v-if="needsLocation" class="text-sm text-amber-700">Completa el municipio de tu perfil o comercio para ver lo que buscan cerca.</p>
    <p v-else-if="!rows.length" class="text-sm text-gray-400">Por ahora no hay búsquedas abiertas.</p>

    <ul v-else class="divide-y divide-gray-100">
      <li v-for="r in rows" :key="r.id" class="py-3 space-y-2">
        <p class="text-sm font-semibold text-gray-900">{{ r.text }}</p>
        <p v-if="r.parish" class="text-xs text-gray-400">{{ r.parish }}</p>
        <p v-if="r.responded" class="text-xs font-semibold text-green-700">Ya respondiste</p>
        <form v-else class="flex gap-2" @submit.prevent="respond(r)">
          <input
            v-model="messages[r.id]"
            maxlength="200"
            placeholder="Opcional: precio o cuántos tienes"
            class="min-w-0 flex-1 rounded-xl border border-gray-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-red-200"
          >
          <button type="submit" class="btn-primary !py-1.5 text-sm flex-shrink-0" :disabled="busy === r.id">
            {{ busy === r.id ? 'Enviando…' : 'Lo tengo' }}
          </button>
        </form>
      </li>
    </ul>
    <p v-if="error" class="mt-2 text-xs text-red-600">{{ error }}</p>
  </section>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import type { WantedFeedRow } from '~/utils/wanted'

const api = useApi()
const toast = useToast()

const rows = ref<WantedFeedRow[]>([])
const needsLocation = ref(false)
// Solo ven este bloque quienes pueden responder (comercio o servicio activo).
const eligible = ref(true)
const messages = reactive<Record<string, string>>({})
const busy = ref<string | null>(null)
const error = ref('')

async function load() {
  try {
    const res = await api.get<{ data: WantedFeedRow[]; meta: { needsLocation: boolean } }>('/catalog/wanted/feed')
    rows.value = res.data
    needsLocation.value = res.meta.needsLocation
  } catch {
    // Sin comercio ni servicio activo (403) o error de red: el bloque no se muestra.
    eligible.value = false
  }
}

async function respond(r: WantedFeedRow) {
  busy.value = r.id
  error.value = ''
  try {
    await api.post(`/catalog/wanted/${r.id}/respond`, { message: (messages[r.id] ?? '').trim() || undefined })
    toast.success('Le avisamos al comprador')
    await load()
  } catch (e: unknown) {
    error.value = getApiErrorMessage(e, 'No se pudo enviar tu respuesta')
  } finally {
    busy.value = null
  }
}

onMounted(load)
</script>
