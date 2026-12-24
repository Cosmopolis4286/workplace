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
      <div class="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div class="bg-white rounded-2xl border border-gray-200 p-4">
          <p class="text-xs font-semibold text-gray-500">Solicitudes de servicio</p>
          <p class="text-3xl font-black text-gray-900">{{ data.requests.requests }}</p>
          <p v-if="trend !== null" class="text-xs" :class="trend >= 0 ? 'text-green-700' : 'text-red-600'">
            {{ trend >= 0 ? '▲' : '▼' }} {{ Math.abs(trend) }}% vs. semana anterior
          </p>
          <p v-if="reqGoal !== 'none'" class="text-xs font-semibold" :class="goalClass(reqGoal)">
            {{ goalText(reqGoal, data.targets.requestsPerWeek, '/sem') }} (prom. {{ avgReq }})
          </p>
        </div>
        <div class="bg-white rounded-2xl border border-gray-200 p-4">
          <p class="text-xs font-semibold text-gray-500">Respondidas en menos de 24 h</p>
          <p class="text-3xl font-black text-gray-900">{{ pctText(data.requests.respondedPct) }}</p>
          <p class="text-xs text-gray-500">{{ data.requests.respondedIn24h }} de {{ data.requests.measurable }} evaluables</p>
          <p v-if="respGoal !== 'none'" class="text-xs font-semibold" :class="goalClass(respGoal)">
            {{ goalText(respGoal, data.targets.respondedPct, '%') }}
          </p>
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
          <p v-if="updGoal !== 'none'" class="text-xs font-semibold" :class="goalClass(updGoal)">
            {{ goalText(updGoal, data.targets.updatedPct, '%') }}
          </p>
        </div>
        <div class="bg-white rounded-2xl border border-gray-200 p-4">
          <p class="text-xs font-semibold text-gray-500">Visitas que terminan en contacto</p>
          <p class="text-3xl font-black text-gray-900">{{ pctText(data.contacts.contactPct) }}</p>
          <p class="text-xs text-gray-500">{{ data.contacts.contacts }} contactos · {{ data.contacts.views }} visitas</p>
          <p v-if="conGoal !== 'none'" class="text-xs font-semibold" :class="goalClass(conGoal)">
            {{ goalText(conGoal, data.targets.contactPct, '%') }}
          </p>
        </div>
      </div>

      <!-- Serie semanal -->
      <section class="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
        <h3 class="text-sm font-bold text-gray-900">Semana a semana</h3>
        <p v-if="!data.requests.requests" class="text-sm text-gray-500">
          Todavía no hay solicitudes en este período{{ data.locality ? ` para ${data.locality}` : '' }}.
        </p>
        <div class="overflow-x-auto">
          <table class="w-full text-sm table-stack" v-stack-table>
            <thead>
              <tr class="text-left text-xs text-gray-500">
                <th class="py-1 pr-3 font-semibold">Semana del</th>
                <th class="py-1 pr-3 font-semibold text-right">Solicitudes</th>
                <th class="py-1 pr-3 font-semibold text-right">&lt; 24 h</th>
                <th class="py-1 pr-3 font-semibold text-right">Contactos</th>
                <th class="py-1 font-semibold sm:w-1/4 text-right sm:text-left">% resp.</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="w in data.requests.weekly" :key="w.weekStart">
                <td class="py-2 pr-3 text-gray-700">{{ weekLabel(w.weekStart) }}</td>
                <td class="py-2 pr-3 text-right font-semibold text-gray-900">{{ w.requests }}</td>
                <td class="py-2 pr-3 text-right text-gray-700">{{ w.respondedIn24h }}/{{ w.measurable }}</td>
                <td class="py-2 pr-3 text-right text-gray-700">{{ w.contacts ?? 0 }}/{{ w.views ?? 0 }}</td>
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

      <!-- Historial de catálogos -->
      <section class="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
        <h3 class="text-sm font-bold text-gray-900">Catálogos al día, semana a semana</h3>
        <p v-if="!data.history.length" class="text-sm text-gray-500">
          El historial empieza a guardarse cada domingo; aún no hay semanas cerradas{{ data.locality ? ` para ${data.locality}` : '' }}.
        </p>
        <div v-else class="overflow-x-auto">
          <table class="w-full text-sm table-stack" v-stack-table>
            <thead>
              <tr class="text-left text-xs text-gray-500">
                <th class="py-1 pr-3 font-semibold">Semana del</th>
                <th class="py-1 pr-3 font-semibold text-right">Publicados</th>
                <th class="py-1 pr-3 font-semibold text-right">Al día</th>
                <th class="py-1 font-semibold text-right">%</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="h in data.history" :key="h.weekStart">
                <td class="py-2 pr-3 text-gray-700">{{ weekLabel(h.weekStart) }}</td>
                <td class="py-2 pr-3 text-right text-gray-900">{{ h.published }}</td>
                <td class="py-2 pr-3 text-right text-gray-700">{{ h.updatedThisWeek }}/{{ h.withCatalog }}</td>
                <td class="py-2 text-right font-semibold text-gray-900">{{ pctText(h.updatedPct) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Metas de éxito -->
      <section class="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
        <h3 class="text-sm font-bold text-gray-900">Metas de éxito del piloto</h3>
        <p class="text-xs text-gray-500">Las define el equipo local. Déjalas vacías para no medir contra una meta.</p>
        <form class="grid grid-cols-2 lg:grid-cols-4 gap-3" @submit.prevent="saveTargets">
          <label v-for="f in targetFields" :key="f.key" class="text-xs font-semibold text-gray-600 space-y-1">
            <span class="block">{{ f.label }}</span>
            <input v-model="form[f.key]" type="number" inputmode="numeric" min="0" :max="f.max" class="input-field !py-2 w-full" :placeholder="f.hint">
          </label>
          <div class="col-span-2 lg:col-span-4">
            <button type="submit" class="btn-primary !py-2 text-sm" :disabled="saving">{{ saving ? 'Guardando…' : 'Guardar metas' }}</button>
          </div>
        </form>
      </section>

      <p class="text-xs text-gray-500">
        «Contacto» es tocar el teléfono, WhatsApp o una red social en la tienda pública (una vez por visita y tienda). Solo se suma un contador diario: no se guarda quién visita.
        La localidad de una solicitud es la del prestador. El historial de catálogos se guarda cada domingo, desde que existe esta función.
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
import { useToast } from '~/composables/ui/useToast'
import {
  avgRequestsPerWeek, barHeight, goalState, goalText, parseTarget, pctText, requestsTrend, weekLabel,
  type GoalState, type PilotHistoryPoint, type PilotTargets, type PilotWeek,
} from '~/utils/pilot'

interface PilotData {
  locality: string | null
  weeks: number
  requests: { requests: number; measurable: number; respondedIn24h: number; respondedPct: number | null; weekly: PilotWeek[] }
  commerces: { published: number; withCatalog: number; updatedThisWeek: number; updatedPct: number | null; notUpdated: number }
  contacts: { views: number; contacts: number; contactPct: number | null }
  history: PilotHistoryPoint[]
  targets: PilotTargets
  localities: string[]
}

type TargetKey = keyof PilotTargets
const targetFields: { key: TargetKey; label: string; max: number; hint: string }[] = [
  { key: 'requestsPerWeek', label: 'Solicitudes por semana', max: 100000, hint: 'Ej. 20' },
  { key: 'respondedPct', label: '% respondidas en 24 h', max: 100, hint: 'Ej. 70' },
  { key: 'updatedPct', label: '% catálogos al día', max: 100, hint: 'Ej. 60' },
  { key: 'contactPct', label: '% visitas que contactan', max: 100, hint: 'Ej. 10' },
]

const api = useApi()
const data = ref<PilotData | null>(null)
const loading = ref(false)
const error = ref('')
const locality = ref('')
const weeks = ref(4)

const gate = ref<{ days: number; shown: number; clicked: number; clickedPct: number | null } | null>(null)

const toast = useToast()
const saving = ref(false)
const form = ref<Record<TargetKey, string>>({ requestsPerWeek: '', respondedPct: '', updatedPct: '', contactPct: '' })

const avgReq = computed(() => (data.value ? avgRequestsPerWeek(data.value.requests.weekly) : 0))
const reqGoal = computed<GoalState>(() => goalState(data.value ? avgReq.value : null, data.value?.targets.requestsPerWeek))
const respGoal = computed<GoalState>(() => goalState(data.value?.requests.respondedPct, data.value?.targets.respondedPct))
const updGoal = computed<GoalState>(() => goalState(data.value?.commerces.updatedPct, data.value?.targets.updatedPct))
const conGoal = computed<GoalState>(() => goalState(data.value?.contacts.contactPct, data.value?.targets.contactPct))
const goalClass = (g: GoalState) => (g === 'met' ? 'text-green-700' : g === 'below' ? 'text-amber-700' : 'text-gray-500')

function fillForm(t: PilotTargets) {
  for (const f of targetFields) form.value[f.key] = t[f.key] === undefined ? '' : String(t[f.key])
}

async function saveTargets() {
  const body: Record<string, number | null> = {}
  for (const f of targetFields) {
    const v = parseTarget(form.value[f.key], f.max)
    if (v === undefined) {
      toast.error(`«${f.label}»: usa un número entre 0 y ${f.max}`)
      return
    }
    body[f.key] = v
  }
  saving.value = true
  try {
    const next = await api.put<PilotTargets>('/admin/pilot/targets', body)
    if (data.value) data.value.targets = next
    fillForm(next)
    toast.success('Metas guardadas')
  } catch (e) {
    toast.error(getApiErrorMessage(e, 'No se pudieron guardar las metas'))
  } finally {
    saving.value = false
  }
}

const trend = computed(() => (data.value ? requestsTrend(data.value.requests.weekly) : null))

async function load() {
  loading.value = true
  error.value = ''
  try {
    const params = new URLSearchParams({ weeks: String(weeks.value) })
    if (locality.value) params.set('locality', locality.value)
    data.value = await api.get<PilotData>(`/admin/pilot?${params.toString()}`)
    gate.value = await api.get<NonNullable<typeof gate.value>>('/admin/pilot/search-gate').catch(() => null)
    fillForm(data.value.targets)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudieron cargar los indicadores')
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>
