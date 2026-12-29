<template>
  <NuxtLayout :name="layout">
    <div class="max-w-4xl mx-auto px-4 py-6">
      <header class="mb-5">
        <h1 class="text-2xl sm:text-3xl font-black text-gray-900">Directorio útil</h1>
        <p class="text-sm text-gray-500 mt-1">Farmacias de turno, emergencias, servicios y oficinas de la zona, con su teléfono y horario. No necesitas cuenta.</p>
      </header>

      <input
        v-model="search" type="search" placeholder="Busca por nombre, zona o dirección…" aria-label="Buscar"
        class="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none focus:border-workplace-red mb-3"
        @input="onSearchInput"
      />

      <div class="flex flex-wrap gap-2 mb-4">
        <button
          class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
          :class="onDutyOnly ? 'bg-green-600 border-green-600 text-white' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'"
          @click="toggleOnDuty"
        >🟢 De turno ahora</button>
        <button
          class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
          :class="!category ? 'bg-gray-900 border-gray-900 text-white' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'"
          @click="setCategory(null)"
        >Todo</button>
        <button
          v-for="c in PLACE_CATEGORIES" :key="c.value"
          class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
          :class="category === c.value ? 'bg-gray-900 border-gray-900 text-white' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'"
          @click="setCategory(c.value)"
        >{{ c.emoji }} {{ c.label }}</button>
      </div>

      <p v-if="error" class="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{{ error }}</p>
      <p v-if="loading" class="text-sm text-gray-500 py-8 text-center">Cargando…</p>
      <p v-else-if="!places.length" class="text-sm text-gray-500 py-8 text-center">
        {{ onDutyOnly ? 'No hay lugares de turno registrados ahora mismo.' : 'No encontramos lugares con ese filtro.' }}
      </p>

      <ul v-else class="space-y-3">
        <li v-for="p in places" :key="p.id" class="card p-4" :class="p.onDuty ? 'border-l-4 border-l-green-500' : ''">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="font-semibold text-gray-900">{{ p.name }}</p>
              <p class="text-xs text-gray-500">{{ categoryLabel(p.category) }}<template v-if="p.area"> · {{ p.area }}</template></p>
            </div>
            <span v-if="p.onDuty" class="flex-shrink-0 rounded-full bg-green-50 text-green-700 text-[11px] font-semibold px-2 py-1">{{ onDutyLabel(p.onDutyUntil) }}</span>
          </div>
          <p v-if="p.address" class="text-sm text-gray-700 mt-2">📍 {{ p.address }}</p>
          <p v-if="p.hours" class="text-sm text-gray-700 mt-1">🕒 {{ p.hours }}</p>
          <p v-if="p.notes" class="text-xs text-gray-500 mt-1">{{ p.notes }}</p>
          <p class="text-[11px] mt-2" :class="p.stale ? 'text-amber-700' : 'text-gray-400'">
            <template v-if="p.stale">⚠️ Este dato lleva tiempo sin revisarse: confirma antes de ir. · </template>{{ verifiedLabel(p.lastVerifiedAt) }}
          </p>
          <div v-if="p.phone || p.whatsapp" class="flex flex-wrap gap-2 mt-3">
            <a v-if="p.phone" :href="telHref(p.phone)" class="rounded-lg bg-gray-900 text-white text-xs font-semibold px-3 py-2">📞 Llamar {{ p.phone }}</a>
            <a
              v-if="p.whatsapp && whatsappHref(p.whatsapp)" :href="whatsappHref(p.whatsapp)!" target="_blank" rel="noopener"
              class="rounded-lg bg-green-600 text-white text-xs font-semibold px-3 py-2"
            >💬 WhatsApp</a>
          </div>

          <button
            v-if="reportedId !== p.id"
            class="mt-3 text-[11px] text-gray-400 hover:text-workplace-red underline"
            @click="openReport(p.id)"
          >Reportar un dato malo</button>
          <p v-else-if="reportDone" class="mt-3 text-xs text-green-700">¡Gracias! Avisamos al equipo para que lo revise.</p>

          <form v-if="reportingId === p.id" class="mt-2 rounded-lg bg-gray-50 border border-gray-200 p-3 space-y-2" @submit.prevent="sendReport(p.id)">
            <select v-model="reportReason" class="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs">
              <option v-for="r in PLACE_REPORT_REASONS" :key="r.value" :value="r.value">{{ r.label }}</option>
            </select>
            <input v-model="reportComment" maxlength="200" placeholder="Detalle (opcional): el número correcto, desde cuándo…" class="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs" />
            <p v-if="reportError" class="text-xs text-red-600">{{ reportError }}</p>
            <div class="flex gap-2">
              <button type="submit" :disabled="reporting" class="rounded-lg bg-gray-900 text-white text-xs font-semibold px-3 py-1.5 disabled:opacity-50">{{ reporting ? 'Enviando…' : 'Enviar aviso' }}</button>
              <button type="button" class="rounded-lg border border-gray-300 text-xs px-3 py-1.5" @click="reportingId = null">Cancelar</button>
            </div>
          </form>
        </li>
      </ul>
      <p class="text-xs text-gray-400 mt-6">Los datos los mantiene el equipo de WorkPlace. Si algo cambió, avísanos con «Reportar un dato malo».</p>
    </div>
  </NuxtLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { useAuth } from '~/composables/auth/useAuth'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { PLACE_CATEGORIES, PLACE_REPORT_REASONS, categoryLabel, onDutyLabel, telHref, verifiedLabel, whatsappHref, type PlaceCategory, type ReportReason, type UsefulPlace } from '~/utils/directory'

definePageMeta({ layout: false })
useHead({
  title: 'Directorio útil de la zona · WorkPlace',
  meta: [{ name: 'description', content: 'Farmacias de turno, emergencias, servicios y oficinas de tu zona con teléfono y horario.' }],
})

const { get, post } = useApi()
const { isAuthenticated } = useAuth()
const layout = computed(() => (isAuthenticated.value ? 'default' : 'public'))

const places = ref<UsefulPlace[]>([])
const loading = ref(true)
const error = ref<string | null>(null)
const search = ref('')
const category = ref<PlaceCategory | null>(null)
const onDutyOnly = ref(false)
let timer: ReturnType<typeof setTimeout> | null = null

async function load() {
  loading.value = true
  error.value = null
  try {
    const params = new URLSearchParams()
    if (category.value) params.set('category', category.value)
    if (search.value.trim()) params.set('q', search.value.trim())
    if (onDutyOnly.value) params.set('onDuty', '1')
    const qs = params.toString()
    const res = await get<{ data: UsefulPlace[] }>(`/directory${qs ? `?${qs}` : ''}`)
    places.value = res.data
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No pudimos cargar el directorio')
  } finally {
    loading.value = false
  }
}

function onSearchInput() {
  if (timer) clearTimeout(timer)
  timer = setTimeout(load, 300)
}
function setCategory(c: PlaceCategory | null) {
  category.value = c
  load()
}
function toggleOnDuty() {
  onDutyOnly.value = !onDutyOnly.value
  load()
}

// ─── Reportar un dato malo ───
const reportingId = ref<string | null>(null)
const reportedId = ref<string | null>(null)
const reportDone = ref(false)
const reportReason = ref<ReportReason>('WRONG_PHONE')
const reportComment = ref('')
const reporting = ref(false)
const reportError = ref<string | null>(null)

function openReport(id: string) {
  reportingId.value = id
  reportReason.value = 'WRONG_PHONE'
  reportComment.value = ''
  reportError.value = null
}

async function sendReport(id: string) {
  reporting.value = true
  reportError.value = null
  try {
    await post(`/directory/${id}/report`, { reason: reportReason.value, comment: reportComment.value.trim() || undefined })
    reportedId.value = id
    reportDone.value = true
    reportingId.value = null
  } catch (e) {
    reportError.value = getApiErrorMessage(e, 'No pudimos enviar el aviso. Inténtalo de nuevo.')
  } finally {
    reporting.value = false
  }
}

onMounted(load)
</script>
