<template>
  <div>
    <PageHeader
      title="Mis alertas de empleo"
      description="Guarda lo que buscas y te avisamos cuando alguien publique un empleo que lo incluya. Puedes tener hasta 5."
      :icon="BellAlertIcon"
    />

    <form class="card-premium p-5 mb-6 space-y-3 !transform-none" @submit.prevent="add">
      <label for="job-alert-query" class="block text-sm font-semibold text-gray-800">Nueva alerta</label>
      <input
        id="job-alert-query"
        v-model="query"
        type="text"
        maxlength="80"
        placeholder="Ej: cajero, chef en Caracas, diseñador remoto"
        class="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200"
      />
      <div class="flex items-center justify-between gap-3">
        <span class="text-xs text-gray-400">{{ alerts.length }}/{{ max }} alertas · 3 a 80 caracteres</span>
        <button type="submit" class="btn-primary !py-2 text-sm" :disabled="!text || saving || full">
          {{ saving ? 'Guardando…' : 'Guardar alerta' }}
        </button>
      </div>
      <p v-if="full" class="text-xs text-amber-700">Ya tienes {{ max }} alertas. Quita una para guardar otra.</p>
      <p v-if="error" class="text-xs text-red-600" role="alert">{{ error }}</p>
    </form>

    <div v-if="loading" class="text-center text-gray-400 py-12">Cargando…</div>
    <p v-else-if="!alerts.length" class="text-center text-gray-400 py-12">
      Todavía no tienes alertas. Guarda una arriba o desde una búsqueda de empleos sin resultados.
    </p>

    <ul v-else class="space-y-3">
      <li v-for="a in alerts" :key="a.id" class="card-premium p-4 !transform-none flex items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="font-semibold text-gray-900 truncate">{{ a.query }}</p>
          <p class="text-xs text-gray-500 mt-0.5">Creada {{ createdLabel(a.createdAt) }}</p>
        </div>
        <div class="flex flex-shrink-0 items-center gap-2">
          <NuxtLink
            :to="{ path: '/s', query: { tab: 'empleos', q: a.query } }"
            class="text-xs font-bold text-emerald-700 hover:underline"
          >Ver empleos</NuxtLink>
          <button type="button" class="text-xs font-semibold text-red-600 hover:underline" @click="askRemove(a)">Quitar</button>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { computed, onMounted, ref } from 'vue'
import { BellAlertIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import { useJobAlerts } from '~/composables/jobs/useJobAlerts'
import { useConfirm } from '~/composables/ui/useConfirm'
import { jobAlertText, hasJobAlert, alertCreatedLabel, type JobAlertRow } from '~/utils/jobAlerts'

useHead({ title: 'Mis alertas de empleo' })

const { alerts, max, loading, saving, error, load, save, remove } = useJobAlerts()
const { confirm } = useConfirm()

const query = ref('')
const text = computed(() => {
  const t = jobAlertText(query.value)
  return t && !hasJobAlert(alerts.value, t) ? t : null
})
const full = computed(() => alerts.value.length >= max.value)

async function add() {
  if (!text.value || full.value) return
  if (await save(text.value)) query.value = ''
}

function askRemove(a: JobAlertRow) {
  return confirm({
    title: 'Quitar alerta',
    message: `Dejarás de recibir avisos de empleos que coincidan con «${a.query}».`,
    confirmText: 'Quitar',
    cancelText: 'Cancelar',
    variant: 'danger',
    onConfirm: async () => { if (!(await remove(a))) return error.value },
  })
}

const createdLabel = alertCreatedLabel

onMounted(load)
</script>
