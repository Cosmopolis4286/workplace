<template>
  <div v-if="isAuthenticated || text" class="mb-4">
    <div v-if="text" class="rounded-xl bg-orange-50/70 border border-orange-100 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
      <p class="text-xs text-gray-700">¿No es lo que buscas? Te avisamos cuando alguien publique «{{ text }}» en {{ zone }}.</p>
      <p v-if="alreadySaved" class="text-xs font-semibold text-green-700">✓ Ya tienes esta alerta</p>
      <NuxtLink v-else-if="!isAuthenticated" :to="{ path: '/login', query: { redirect: '/nexo' } }" class="rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-semibold text-white">Inicia sesión para recibir avisos</NuxtLink>
      <button v-else type="button" class="rounded-lg bg-workplace-red px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60" :disabled="saving" @click="saveAlert">
        {{ saving ? 'Guardando…' : '🔔 Avísame' }}
      </button>
    </div>
    <p v-if="error" class="mt-1 text-xs text-red-600" role="alert">{{ error }}</p>

    <div v-if="alerts.length" class="mt-2">
      <p class="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Tus alertas ({{ alerts.length }}/{{ max }})</p>
      <ul class="mt-1 flex flex-wrap gap-1.5">
        <li v-for="a in alerts" :key="a.id" class="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-700">
          🔔 {{ a.query }}<span class="text-gray-400">· {{ a.municipality }}</span>
          <button type="button" class="text-gray-400 hover:text-red-600" :aria-label="`Quitar la alerta ${a.query}`" @click="remove(a)">✕</button>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useAuth } from '~/composables/auth/useAuth'
import { useZoneAlerts } from '~/composables/community/useZoneAlerts'
import { hasZoneAlert, zoneAlertText } from '~/utils/zoneAlerts'

const props = defineProps<{ term: string; zone: string }>()

const { isAuthenticated } = useAuth()
const { alerts, max, saving, error, load, save, remove } = useZoneAlerts()

const text = computed(() => zoneAlertText(props.term))
const alreadySaved = computed(() => !!text.value && hasZoneAlert(alerts.value, text.value, props.zone))

function saveAlert() { if (text.value) save(text.value, props.zone) }

onMounted(() => { if (isAuthenticated.value) load() })
</script>
