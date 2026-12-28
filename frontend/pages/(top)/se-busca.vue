<template>
  <div>
    <PageHeader
      title="Se busca"
      description="Cuenta qué necesitas y los comercios y prestadores de tu municipio que lo tengan te responden. Tu búsqueda dura 7 días."
      :icon="MagnifyingGlassIcon"
    />

    <form class="card-premium p-5 mb-6 space-y-3 !transform-none" @submit.prevent="publish">
      <textarea
        v-model="text"
        rows="2"
        maxlength="200"
        placeholder="Ej: Cilindro de gas de 10 kg, o alguien que arregle neveras"
        class="w-full resize-none rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-200"
      />
      <div class="flex items-center justify-between gap-3">
        <span class="text-xs text-gray-400">{{ text.length }}/200 · máximo 3 búsquedas abiertas</span>
        <button type="submit" class="btn-primary !py-2 text-sm" :disabled="!canPublish || publishing">
          {{ publishing ? 'Publicando…' : 'Publicar búsqueda' }}
        </button>
      </div>
      <p v-if="error" class="text-xs text-red-600">{{ error }}</p>
    </form>

    <!-- Para quien ofrece algo (comercio o servicio): lo que buscan en su zona -->
    <WantedFeedCard class="mb-6" />

    <div v-if="loading" class="text-center text-gray-400 py-12">Cargando…</div>
    <p v-else-if="!posts.length" class="text-center text-gray-400 py-12">Todavía no has publicado ninguna búsqueda.</p>

    <ul v-else class="space-y-4">
      <li v-for="p in posts" :key="p.id" class="card-premium p-5 !transform-none">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="font-semibold text-gray-900">{{ p.text }}</p>
            <p class="text-xs text-gray-500 mt-0.5">{{ stateLabel(p) }}</p>
          </div>
          <button
            v-if="isOpen(p)"
            type="button"
            class="text-xs font-semibold text-gray-500 hover:text-red-600 flex-shrink-0"
            @click="closePost(p)"
          >
            Ya lo conseguí
          </button>
        </div>
        <ul v-if="p.responses.length" class="mt-3 divide-y divide-gray-100 border-t border-gray-100">
          <li v-for="r in p.responses" :key="r.id" class="py-2.5 flex items-center justify-between gap-3">
            <div class="min-w-0">
              <p class="text-sm font-semibold text-gray-900 truncate">{{ responderName(r) }}</p>
              <p v-if="r.message" class="text-xs text-gray-600">{{ r.message }}</p>
            </div>
            <NuxtLink v-if="storeLink(r)" :to="storeLink(r)!" class="text-xs font-semibold text-workplace-red flex-shrink-0">{{ wantedLinkLabel(r) }}</NuxtLink>
          </li>
        </ul>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { computed, onMounted, ref } from 'vue'
import { MagnifyingGlassIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import WantedFeedCard from '~/components/store/WantedFeedCard.vue'
import { useApi } from '~/composables/core/useApi'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { isValidWantedText, isWantedOpen, wantedLinkLabel, wantedResponderName, wantedStateLabel, wantedStoreLink, type WantedPostRow, type WantedResponseRow } from '~/utils/wanted'

const api = useApi()
const toast = useToast()
const route = useRoute()

const text = ref(typeof route.query.q === 'string' ? route.query.q.slice(0, 200) : '')
const posts = ref<WantedPostRow[]>([])
const loading = ref(true)
const publishing = ref(false)
const error = ref('')

const canPublish = computed(() => isValidWantedText(text.value))
const isOpen = (p: WantedPostRow) => isWantedOpen(p)
const stateLabel = (p: WantedPostRow) => wantedStateLabel(p)
const storeLink = (r: WantedResponseRow) => wantedStoreLink(r)
const responderName = (r: WantedResponseRow) => wantedResponderName(r)

async function load() {
  try {
    const res = await api.get<{ data: WantedPostRow[] }>('/catalog/wanted/mine')
    posts.value = res.data
  } catch (e: unknown) {
    error.value = getApiErrorMessage(e, 'No se pudieron cargar tus búsquedas')
  } finally {
    loading.value = false
  }
}

async function publish() {
  if (!canPublish.value) return
  publishing.value = true
  error.value = ''
  try {
    await api.post('/catalog/wanted', { text: text.value })
    toast.success('Búsqueda publicada. Te avisamos cuando un comercio responda.')
    text.value = ''
    await load()
  } catch (e: unknown) {
    error.value = getApiErrorMessage(e, 'No se pudo publicar la búsqueda')
  } finally {
    publishing.value = false
  }
}

async function closePost(p: WantedPostRow) {
  try {
    await api.patch(`/catalog/wanted/${p.id}/close`, {})
    await load()
  } catch (e: unknown) {
    error.value = getApiErrorMessage(e, 'No se pudo cerrar la búsqueda')
  }
}

onMounted(load)
</script>
