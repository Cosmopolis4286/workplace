<template>
  <NuxtLayout name="default">
    <div class="mx-auto max-w-2xl space-y-5 px-4 py-6">
      <NuxtLink to="/nexo" class="text-sm text-gray-500 hover:text-gray-800">← Volver a Nexo</NuxtLink>
      <header>
        <h1 class="text-2xl font-bold text-gray-900">Mis alertas de Nexo 🔔</h1>
        <p class="mt-1 text-sm text-gray-600">
          Guarda lo que buscas y te avisamos cuando un vecino publique algo que lo incluya en esa zona (o solo en una parroquia). Puedes tener hasta {{ max }}.
        </p>
      </header>

      <form class="space-y-3 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm" @submit.prevent="add">
        <label for="zone-alert-query" class="block text-sm font-semibold text-gray-800">Nueva alerta</label>
        <input
          id="zone-alert-query"
          v-model="query"
          type="text"
          maxlength="80"
          placeholder="Ej: gas, plomero, bicicleta"
          class="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-workplace-red"
        />
        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label for="zone-alert-zone" class="block text-xs font-semibold text-gray-600">Zona (municipio)</label>
            <input
              id="zone-alert-zone"
              v-model="zone"
              type="text"
              maxlength="80"
              class="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-workplace-red"
            />
          </div>
          <div>
            <label for="zone-alert-parish" class="block text-xs font-semibold text-gray-600">Parroquia (opcional)</label>
            <input
              id="zone-alert-parish"
              v-model="parish"
              type="text"
              maxlength="80"
              placeholder="Ej: El Triunfo — vacío = todo el municipio"
              class="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-workplace-red"
            />
          </div>
        </div>
        <div class="flex items-center justify-between gap-3">
          <span class="text-xs text-gray-400">{{ alerts.length }}/{{ max }} alertas · 3 a 80 caracteres</span>
          <button type="submit" class="rounded-xl bg-workplace-red px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50" :disabled="!text || !zoneText || saving || full || duplicate">
            {{ saving ? 'Guardando…' : 'Guardar alerta' }}
          </button>
        </div>
        <p v-if="full" class="text-xs text-amber-700">Ya tienes {{ max }} alertas. Quita una para guardar otra.</p>
        <p v-else-if="duplicate" class="text-xs text-green-700">✓ Ya tienes esta alerta.</p>
        <p v-if="error" class="text-xs text-red-600" role="alert">{{ error }}</p>
      </form>

      <p v-if="loading" class="py-10 text-center text-gray-400">Cargando…</p>
      <p v-else-if="!alerts.length" class="py-10 text-center text-sm text-gray-400">
        Todavía no tienes alertas. Guarda una arriba o desde una búsqueda de Nexo sin resultados.
      </p>
      <ul v-else class="space-y-3">
        <li v-for="a in alerts" :key="a.id" class="flex items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <div class="min-w-0">
            <p class="truncate font-semibold text-gray-900">🔔 {{ a.query }}</p>
            <p class="mt-0.5 text-xs text-gray-500">{{ zoneAlertPlace(a) }} · creada {{ alertCreatedLabel(a.createdAt) }}</p>
          </div>
          <div class="flex flex-shrink-0 items-center gap-3">
            <NuxtLink :to="{ path: '/nexo', query: { q: a.query, zona: a.municipality } }" class="text-xs font-bold text-workplace-red hover:underline">Ver en Nexo</NuxtLink>
            <button type="button" class="text-xs font-semibold text-red-600 hover:underline" @click="askRemove(a)">Quitar</button>
          </div>
        </li>
      </ul>
    </div>
  </NuxtLayout>
</template>

<script setup lang="ts">
definePageMeta({ layout: false, middleware: 'auth' })

import { computed, onMounted, ref } from 'vue'
import { useZoneAlerts } from '~/composables/community/useZoneAlerts'
import { useConfirm } from '~/composables/ui/useConfirm'
import { useAuth } from '~/composables/auth/useAuth'
import { alertCreatedLabel } from '~/utils/jobAlerts'
import { hasZoneAlert, zoneAlertPlace, zoneAlertText, type ZoneAlertRow } from '~/utils/zoneAlerts'

useHead({ title: 'Mis alertas de Nexo · WorkPlace', meta: [{ name: 'robots', content: 'noindex' }] })

const { alerts, max, saving, error, load, save, remove } = useZoneAlerts()
const { confirm } = useConfirm()
const { user } = useAuth()

const loading = ref(true)
const query = ref('')
const zone = ref('')
const parish = ref('')

const text = computed(() => zoneAlertText(query.value))
const zoneText = computed(() => zone.value.trim())
const full = computed(() => alerts.value.length >= max.value)
const duplicate = computed(() => !!text.value && !!zoneText.value && hasZoneAlert(alerts.value, text.value, zoneText.value, parish.value))

async function add() {
  if (!text.value || !zoneText.value || full.value || duplicate.value) return
  if (await save(text.value, zoneText.value, parish.value)) query.value = ''
}

function askRemove(a: ZoneAlertRow) {
  return confirm({
    title: 'Quitar alerta',
    message: `Dejarás de recibir avisos de «${a.query}» en ${zoneAlertPlace(a)}.`,
    confirmText: 'Quitar',
    cancelText: 'Cancelar',
    variant: 'danger',
    onConfirm: async () => { await remove(a) },
  })
}

onMounted(async () => {
  zone.value = localStorage.getItem('nexo_zone') || (user.value as { municipality?: string } | null)?.municipality || 'Casacoima'
  await load()
  loading.value = false
})
</script>
