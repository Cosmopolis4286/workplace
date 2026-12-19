<template>
  <div class="p-6 max-w-5xl mx-auto space-y-6">
    <PageHeader
      title="Panel del piloto"
      description="Indicadores de éxito por localidad: cuántas personas piden, qué tan rápido se les responde y cuántos negocios mantienen su catálogo al día. Los umbrales de éxito los define el equipo local."
      :icon="ChartBarIcon"
      :breadcrumb="[{ label: 'Plataforma' }]"
    />

    <!-- Filtros -->
    <div class="flex flex-wrap items-end gap-3">
      <label class="text-xs font-semibold text-gray-600 space-y-1">
        <span class="block">Localidad</span>
        <select v-model="locality" class="input-field !py-2 min-w-[12rem]" @change="load">
          <option value="">Todas</option>
          <option v-for="l in data?.localities || []" :key="l" :value="l">{{ l }}</option>
        </select>
      </label>
      <label class="text-xs font-semibold text-gray-600 space-y-1">
        <span class="block">Período</span>
        <select v-model.number="weeks" class="input-field !py-2" @change="load">
          <option :value="4">Últimas 4 semanas</option>
          <option :value="8">Últimas 8 semanas</option>
          <option :value="12">Últimas 12 semanas</option>
        </select>
      </label>
    </div>

    <p v-if="error" class="text-sm text-red-600">{{ error }}</p>
    <div v-if="loading && !data" class="text-sm text-gray-400">Cargando…</div>

    <template v-if="data">
      <!-- Tarjetas -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div class="bg-white rounded-2xl border border-gray-200 p-4">
          <p class="text-xs font-semibold text-gray-500">Solicitudes de servicio</p>
          <p class="text-3xl font-black text-gray-900">{{ data.requests.requests }}</p>
          <p v-if="trend !== null" class="text-xs" :class="trend >= 0 ? 'text-green-700' : 'text-red-600'">
            {{ trend >= 0 ? '▲' : '▼' }} {{ Math.abs(trend) }}% vs. semana anterior
          </p>
        </div>
        <div class="bg-white rounded-2xl border border-gray-200 p-4">
          <p class="text-xs font-semibold text-gray-500">Respondidas en menos de 24 h</p>
          <p class="text-3xl font-black text-gray-900">{{ pctText(data.requests.respondedPct) }}</p>
          <p class="text-xs text-gray-500">{{ data.requests.respondedIn24h }} de {{ data.requests.measurable }} evaluables</p>
        </div>
        <div class="bg-white rounded-2xl border border-gray-200 p-4">
          <p class="text-xs font-semibold text-gray-500">Negocios publicados</p>
          <p class="text-3xl font-black text-gray-900">{{ data.commerces.published }}</p>
          <p class="text-xs text-gray-500">{{ data.commerces.withCatalog }} con catálogo</p>
        </div>
        <div class="bg-white rounded-2xl border border-gray-200 p-4">
          <p class="text-xs font-semibold text-gray-500">Actualizaron esta semana</p>
          <p class="text-3xl font-black text-gray-900">{{ pctText(data.commerces.updatedPct) }}</p>
          <p class="text-xs text-gray-500">{{ data.commerces.updatedThisWeek }} al día · {{ data.commerces.notUpdated }} sin actualizar</p>
        </div>
      </div>

      <!-- Serie semanal -->
      <section class="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
        <h3 class="text-sm font-bold text-gray-900">Semana a semana</h3>
        <p v-if="!data.requests.requests" class="text-sm text-gray-500">
          Todavía no hay solicitudes en este período{{ data.locality ? ` para ${data.locality}` : '' }}.
        </p>
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="text-left text-xs text-gray-500">
                <th class="py-1 pr-3 font-semibold">Semana del</th>
                <th class="py-1 pr-3 font-semibold text-right">Solicitudes</th>
                <th class="py-1 pr-3 font-semibold text-right">&lt; 24 h</th>
                <th class="py-1 font-semibold sm:w-1/3 text-right sm:text-left">% resp.</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="w in data.requests.weekly" :key="w.weekStart">
                <td class="py-2 pr-3 text-gray-700">{{ weekLabel(w.weekStart) }}</td>
                <td class="py-2 pr-3 text-right font-semibold text-gray-900">{{ w.requests }}</td>
                <td class="py-2 pr-3 text-right text-gray-700">{{ w.respondedIn24h }}/{{ w.measurable }}</td>
                <td class="py-2">
                  <div class="flex items-center gap-2">
                    <div class="hidden sm:block flex-1 h-2 rounded-full bg-gray-100 overflow-hidden" role="img" :aria-label="`Respondido ${pctText(w.respondedPct)}`">
                      <div class="h-full bg-green-500" :style="{ width: barHeight(w.respondedPct) + '%' }" />
                    </div>
                    <span class="text-xs text-gray-600 w-full sm:w-16 text-right">{{ pctText(w.respondedPct) }}</span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="text-xs text-gray-500">
          «Evaluables» son las solicitudes ya respondidas o con más de 24 h de antigüedad. Una respuesta es la primera acción del prestador sobre la solicitud.
        </p>
      </section>

      <section v-if="gate" class="bg-white rounded-2xl border border-gray-200 p-5 space-y-1">
        <h3 class="text-sm font-bold text-gray-900">Tope de búsqueda sin cuenta (últimos {{ gate.days }} días)</h3>
        <p class="text-sm text-gray-700">
          <strong>{{ gate.shown }}</strong> visitantes llegaron a la página 5 ·
          <strong>{{ gate.clicked }}</strong> tocaron «Inicia sesión» ({{ pctText(gate.clickedPct) }})
        </p>
        <p class="text-xs text-gray-500">Solo cuentas por día; no se guarda quién es el visitante. Una visita cuenta una vez por sesión del navegador.</p>
      </section>

      <p class="text-xs text-gray-500">
        Aún no se mide «visitas sin cuenta que terminan en contacto»: hoy no se registra qué visitante contacta a un negocio, y se evita guardar datos de personas anónimas.
        La localidad de una solicitud es la del prestador. La actualización del catálogo es una foto de hoy, sin historial.
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { computed, onMounted, ref } from 'vue'
import { ChartBarIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import { useApi } from '~/composables/core/useApi'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { barHeight, pctText, requestsTrend, weekLabel, type PilotWeek } from '~/utils/pilot'

interface PilotData {
  locality: string | null
  weeks: number
  requests: { requests: number; measurable: number; respondedIn24h: number; respondedPct: number | null; weekly: PilotWeek[] }
  commerces: { published: number; withCatalog: number; updatedThisWeek: number; updatedPct: number | null; notUpdated: number }
  localities: string[]
}

const api = useApi()
const data = ref<PilotData | null>(null)
const loading = ref(false)
const error = ref('')
const locality = ref('')
const weeks = ref(4)

const gate = ref<{ days: number; shown: number; clicked: number; clickedPct: number | null } | null>(null)

const trend = computed(() => (data.value ? requestsTrend(data.value.requests.weekly) : null))

async function load() {
  loading.value = true
  error.value = ''
  try {
    const params = new URLSearchParams({ weeks: String(weeks.value) })
    if (locality.value) params.set('locality', locality.value)
    data.value = await api.get<PilotData>(`/admin/pilot?${params.toString()}`)
    gate.value = await api.get<NonNullable<typeof gate.value>>('/admin/pilot/search-gate').catch(() => null)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudieron cargar los indicadores')
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>
