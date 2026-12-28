<template>
  <div v-if="text" class="mx-auto mb-5 max-w-md rounded-2xl border border-red-100 bg-red-50/60 px-4 py-4 text-left">
    <template v-if="published">
      <p class="text-sm font-bold text-green-700">✓ Publicamos tu búsqueda</p>
      <p class="mt-0.5 text-xs text-gray-600">
        Avisamos a {{ copy.who }} de tu zona que buscas «{{ text }}». Te avisamos cuando uno responda.
      </p>
      <NuxtLink to="/se-busca" class="mt-2 inline-block text-xs font-semibold text-red-600 underline underline-offset-2">Ver mis búsquedas</NuxtLink>
    </template>
    <template v-else>
      <p class="text-sm font-bold text-gray-900">{{ copy.title }}</p>
      <p class="mt-0.5 text-xs text-gray-600">
        Publica «{{ text }}» y avisamos a {{ copy.who }} de tu zona. Te llega un aviso cuando alguno responda.
      </p>
      <p v-if="error" class="mt-2 text-xs font-medium text-red-700" role="alert">
        {{ error }}
        <NuxtLink v-if="needsLocation" to="/settings" class="underline underline-offset-2">Completar mi ubicación</NuxtLink>
      </p>
      <NuxtLink
        v-if="!isAuthenticated"
        to="/login"
        class="mt-3 inline-block rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
      >Inicia sesión para publicar lo que buscas</NuxtLink>
      <button
        v-else
        type="button"
        class="mt-3 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
        :disabled="publishing"
        @click="publish"
      >{{ publishing ? 'Publicando…' : 'Publicar lo que busco' }}</button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { useAuth } from '~/composables/auth/useAuth'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { wantedTextFromSearch } from '~/utils/wanted'

const props = withDefaults(defineProps<{ term: string; kind?: 'productos' | 'servicios' }>(), { kind: 'productos' })

const copy = computed(() =>
  props.kind === 'servicios'
    ? { title: '¿No encuentras quién lo haga? Que te respondan los prestadores', who: 'los prestadores y comercios' }
    : { title: '¿No lo encuentras? Que te respondan los comercios', who: 'los comercios' },
)

const api = useApi()
const { isAuthenticated } = useAuth()

const text = computed(() => wantedTextFromSearch(props.term))
const publishing = ref(false)
const published = ref(false)
const error = ref('')
const needsLocation = computed(() => /municipio/i.test(error.value))

// Otra búsqueda sin resultados es otra necesidad: se vuelve a ofrecer.
watch(text, () => { published.value = false; error.value = '' })

async function publish() {
  if (!text.value || publishing.value) return
  publishing.value = true
  error.value = ''
  try {
    await api.post('/catalog/wanted', { text: text.value })
    published.value = true
  } catch (e: unknown) {
    error.value = getApiErrorMessage(e, 'No se pudo publicar la búsqueda. Intenta de nuevo.')
  } finally {
    publishing.value = false
  }
}
</script>
