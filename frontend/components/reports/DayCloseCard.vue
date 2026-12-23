<template>
  <div class="card overflow-hidden">
    <div class="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <div class="w-9 h-9 rounded-xl bg-indigo-100 flex items-center justify-center">
          <MoonIcon class="h-5 w-5 text-indigo-600" />
        </div>
        <div>
          <h2 class="text-sm font-semibold text-gray-900">Cierre del día</h2>
          <p class="text-xs text-gray-400">Lo vendido, lo que salió y cómo cuadró la caja</p>
        </div>
      </div>
      <div class="flex items-center gap-1">
        <button class="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50" aria-label="Día anterior" @click="move(-1)">
          <ChevronLeftIcon class="h-4 w-4" />
        </button>
        <span class="px-2 text-sm font-medium text-gray-700 min-w-[9.5rem] text-center">{{ dateLabel(date) }}</span>
        <button class="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-40" aria-label="Día siguiente" :disabled="date >= today" @click="move(1)">
          <ChevronRightIcon class="h-4 w-4" />
        </button>
      </div>
    </div>

    <div class="p-6">
      <div v-if="loading" class="space-y-3 animate-pulse">
        <div v-for="i in 4" :key="i" class="h-5 bg-gray-100 rounded" />
      </div>
      <p v-else-if="error" class="text-sm text-red-600">{{ error }}</p>

      <template v-else-if="close">
        <dl class="text-sm space-y-1.5">
          <div class="flex justify-between font-semibold text-gray-900">
            <dt>Ventas ({{ close.sales.count }})</dt>
            <dd>{{ usd(close.sales.usd) }}<span v-if="close.sales.ves > 0" class="text-gray-500 font-medium"> + Bs {{ num(close.sales.ves) }}</span></dd>
          </div>
          <div v-for="m in close.sales.byMethodUsd" :key="'u' + m.method" class="flex justify-between text-gray-500 pl-3">
            <dt>{{ methodLabel(m.method) }}</dt><dd>{{ usd(m.total) }}</dd>
          </div>
          <div v-for="m in close.sales.byMethodVes" :key="'b' + m.method" class="flex justify-between text-gray-500 pl-3">
            <dt>{{ methodLabel(m.method) }} en Bs</dt><dd>Bs {{ num(m.total) }}</dd>
          </div>
          <div v-if="close.purchases > 0" class="flex justify-between text-gray-700 pt-2"><dt>Compras</dt><dd>− {{ usd(close.purchases) }}</dd></div>
          <div v-if="close.expenses > 0" class="flex justify-between text-gray-700"><dt>Gastos</dt><dd>− {{ usd(close.expenses) }}</dd></div>
          <div class="flex justify-between border-t border-gray-100 pt-2 font-bold" :class="close.netUsd < 0 ? 'text-red-600' : 'text-emerald-700'">
            <dt>Queda del día en $</dt><dd>{{ close.netUsd < 0 ? '−' : '' }}{{ usd(Math.abs(close.netUsd)) }}</dd>
          </div>
          <div v-if="close.losses.count > 0" class="flex justify-between text-orange-700">
            <dt>Mermas ({{ close.losses.count }})</dt><dd>{{ usd(close.losses.costUsd) }}</dd>
          </div>
          <div v-for="(s, i) in close.cash" :key="i" class="flex justify-between text-gray-600">
            <dt>Caja cerrada</dt>
            <dd>
              <span v-if="s.difference !== null">{{ diff('$', s.difference, usd) }}</span>
              <span v-if="s.differenceVes !== null"> · {{ diff('Bs', s.differenceVes, bs) }}</span>
            </dd>
          </div>
        </dl>
        <p class="mt-3 text-xs text-gray-400">
          «Queda del día» es ventas en $ menos compras y gastos de ese día. No incluye lo cobrado en Bs ni lo que se fió.
        </p>
        <div class="mt-4 flex flex-wrap gap-2">
          <a :href="whatsappUrl" target="_blank" rel="noopener" class="btn-secondary text-sm inline-flex items-center gap-1">
            <ChatBubbleLeftEllipsisIcon class="h-4 w-4" /> Enviar por WhatsApp
          </a>
          <button class="btn-secondary text-sm inline-flex items-center gap-1" @click="copy">
            <ClipboardDocumentIcon class="h-4 w-4" /> {{ copied ? 'Copiado' : 'Copiar resumen' }}
          </button>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ChatBubbleLeftEllipsisIcon, ChevronLeftIcon, ChevronRightIcon, ClipboardDocumentIcon, MoonIcon } from '@heroicons/vue/24/outline'
import { useApi } from '~/composables/core/useApi'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { useAuth } from '~/composables/auth/useAuth'
import { dateLabel, dayCloseText, methodLabel, shiftDay, type DayClose } from '~/utils/dayClose'

const { get } = useApi()
const { commerce } = useAuth()

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' })
const date = ref(today)
const close = ref<DayClose | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
const copied = ref(false)

const usd = (n: number) => '$' + n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const num = (n: number) => n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const bs = (n: number) => 'Bs ' + num(n)
const diff = (label: string, d: number, fmt: (n: number) => string) =>
  Math.abs(d) < 0.005 ? `${label} cuadró` : `${label} ${d > 0 ? 'sobran' : 'faltan'} ${fmt(Math.abs(d))}`

// Si se cambia de día rápido, la respuesta vieja no pisa la nueva.
let seq = 0
async function load() {
  const mine = ++seq
  loading.value = true
  error.value = null
  try {
    const res = await get<DayClose>(`/reports/day-close?date=${date.value}`)
    if (mine === seq) close.value = res
  } catch (e) {
    if (mine === seq) error.value = getApiErrorMessage(e, 'No se pudo cargar el cierre del día')
  } finally {
    if (mine === seq) loading.value = false
  }
}

function move(delta: number) { date.value = shiftDay(date.value, delta) }

const text = computed(() => (close.value ? dayCloseText(close.value, commerce.value?.name) : ''))
const whatsappUrl = computed(() => `https://wa.me/?text=${encodeURIComponent(text.value)}`)

async function copy() {
  try {
    await navigator.clipboard.writeText(text.value)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch { /* sin permiso de portapapeles: queda el botón de WhatsApp */ }
}

watch(date, load)
onMounted(load)
</script>
