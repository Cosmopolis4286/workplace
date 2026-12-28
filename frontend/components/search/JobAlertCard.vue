<template>
  <div v-if="text || alerts.length" class="mx-auto mb-5 max-w-md rounded-2xl border border-emerald-100 bg-emerald-50/60 px-4 py-4 text-left">
    <template v-if="text">
      <p class="text-sm font-bold text-gray-900">¿Todavía no hay? Que te avisemos</p>
      <p class="mt-0.5 text-xs text-gray-600">
        Guarda «{{ text }}» y te llega un aviso cuando alguien publique un empleo que lo incluya.
      </p>
      <p v-if="error" class="mt-2 text-xs font-medium text-red-700" role="alert">{{ error }}</p>
      <p v-if="alreadySaved" class="mt-3 text-xs font-semibold text-emerald-700">✓ Ya tienes esta alerta: te avisamos cuando haya.</p>
      <NuxtLink
        v-else-if="!isAuthenticated"
        to="/login"
        class="mt-3 inline-block rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
      >Inicia sesión para recibir avisos</NuxtLink>
      <button
        v-else
        type="button"
        class="mt-3 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
        :disabled="saving"
        @click="save"
      >{{ saving ? 'Guardando…' : 'Avísame cuando haya' }}</button>
    </template>

    <div v-if="alerts.length" :class="text ? 'mt-4 border-t border-emerald-100 pt-3' : ''">
      <p class="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
        Tus alertas ({{ alerts.length }}/{{ max }}) ·
        <NuxtLink to="/job-alerts" class="normal-case text-emerald-700 underline underline-offset-2">Administrar</NuxtLink>
      </p>
      <ul class="mt-1.5 flex flex-wrap gap-1.5">
        <li v-for="a in alerts" :key="a.id" class="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-gray-700 shadow-sm">
          {{ a.query }}
          <button type="button" class="text-gray-400 hover:text-red-600" :aria-label="`Quitar la alerta ${a.query}`" @click="remove(a)">✕</button>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useAuth } from '~/composables/auth/useAuth'
import { useJobAlerts } from '~/composables/jobs/useJobAlerts'
import { jobAlertText, hasJobAlert, type JobAlertRow } from '~/utils/jobAlerts'

const props = defineProps<{ term: string }>()

const { isAuthenticated } = useAuth()
const { alerts, max, saving, error, load, save: saveAlert, remove: removeAlert } = useJobAlerts()

const text = computed(() => jobAlertText(props.term))
const alreadySaved = computed(() => !!text.value && hasJobAlert(alerts.value, text.value))

function save() { if (text.value) saveAlert(text.value) }
function remove(a: JobAlertRow) { removeAlert(a) }

onMounted(() => { if (isAuthenticated.value) load() })
</script>
