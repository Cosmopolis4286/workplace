<template>
  <div class="card overflow-hidden">
    <div class="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <div class="w-9 h-9 rounded-xl bg-emerald-100 flex items-center justify-center">
          <DocumentTextIcon class="h-5 w-5 text-emerald-600" />
        </div>
        <div>
          <h2 class="text-sm font-semibold text-gray-900">Ingresos y gastos del mes</h2>
          <p class="text-xs text-gray-400">Lo que entró, lo que se gastó y lo que quedó</p>
        </div>
      </div>
      <div class="flex items-center gap-1">
        <button class="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50" aria-label="Mes anterior" @click="move(-1)">
          <ChevronLeftIcon class="h-4 w-4" />
        </button>
        <span class="px-2 text-sm font-medium text-gray-700 capitalize min-w-[8.5rem] text-center">{{ monthLabel(month) }}</span>
        <button class="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-40" aria-label="Mes siguiente" :disabled="month >= currentMonth" @click="move(1)">
          <ChevronRightIcon class="h-4 w-4" />
        </button>
      </div>
    </div>

    <div class="p-6">
      <div v-if="loading" class="space-y-3 animate-pulse">
        <div v-for="i in 4" :key="i" class="h-5 bg-gray-100 rounded" />
      </div>
      <p v-else-if="error" class="text-sm text-red-600">{{ error }}</p>

      <template v-else-if="statement">
        <dl class="text-sm space-y-1.5">
          <div class="flex justify-between font-semibold text-gray-900">
            <dt>Ingresos</dt><dd>{{ usd(statement.income.total) }}</dd>
          </div>
          <div v-if="statement.income.orders > 0" class="flex justify-between text-gray-500 pl-3">
            <dt>Pedidos</dt><dd>{{ usd(statement.income.orders) }}</dd>
          </div>
          <div v-if="statement.income.counterSalesUsd > 0" class="flex justify-between text-gray-500 pl-3">
            <dt>Ventas de mostrador en $</dt><dd>{{ usd(statement.income.counterSalesUsd) }}</dd>
          </div>
          <div v-if="statement.income.counterSalesVes > 0" class="flex justify-between text-gray-500 pl-3">
            <dt>Ventas de mostrador en Bs</dt>
            <dd>
              Bs {{ num(statement.income.counterSalesVes) }}
              <span v-if="statement.income.vesConverted" class="text-gray-400">≈ {{ usd(statement.income.counterSalesVesInUsd) }}</span>
              <span v-else class="text-amber-600">sin tasa: no suma</span>
            </dd>
          </div>
          <div v-if="statement.income.services > 0" class="flex justify-between text-gray-500 pl-3">
            <dt>Servicios cerrados</dt><dd>{{ usd(statement.income.services) }}</dd>
          </div>

          <template v-if="!statement.isFreelancer">
            <div class="flex justify-between text-gray-700 pt-2">
              <dt>Compras de mercancía</dt><dd>− {{ usd(statement.purchases) }}</dd>
            </div>
            <div class="flex justify-between text-gray-700">
              <dt>Gastos</dt><dd>− {{ usd(statement.expenses.total) }}</dd>
            </div>
            <div v-for="c in statement.expenses.byCategory.slice(0, 5)" :key="c.name" class="flex justify-between text-gray-400 pl-3">
              <dt>{{ c.name }}</dt><dd>{{ usd(c.total) }}</dd>
            </div>
            <div class="flex justify-between border-t border-gray-100 pt-2 text-base font-bold" :class="statement.net < 0 ? 'text-red-600' : 'text-emerald-700'">
              <dt>Queda</dt>
              <dd>
                {{ statement.net < 0 ? '−' : '' }}{{ usd(Math.abs(statement.net)) }}
                <span v-if="statement.marginPct !== null" class="text-xs font-medium text-gray-400">({{ statement.marginPct }} %)</span>
              </dd>
            </div>
          </template>
        </dl>

        <p class="mt-3 text-xs text-gray-400">
          Es flujo del mes (ingresos − compras − gastos), no contabilidad. Los Bs se convierten a la tasa de hoy.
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
import { ChatBubbleLeftEllipsisIcon, ChevronLeftIcon, ChevronRightIcon, ClipboardDocumentIcon, DocumentTextIcon } from '@heroicons/vue/24/outline'
import { useApi } from '~/composables/core/useApi'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { useAuth } from '~/composables/auth/useAuth'
import { monthLabel, shiftMonth, statementText, type IncomeStatement } from '~/utils/incomeStatement'

const { get } = useApi()
const { commerce } = useAuth()

// Mes actual en hora local del navegador (el negocio está en Caracas).
const currentMonth = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' }).slice(0, 7)
const month = ref(currentMonth)
const statement = ref<IncomeStatement | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
const copied = ref(false)

const usd = (n: number) => '$' + n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const num = (n: number) => n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// Si se cambia de mes rápido, la respuesta vieja no pisa la nueva.
let seq = 0
async function load() {
  const mine = ++seq
  loading.value = true
  error.value = null
  try {
    const res = await get<IncomeStatement>(`/reports/income-statement?month=${month.value}`)
    if (mine === seq) statement.value = res
  } catch (e) {
    if (mine === seq) error.value = getApiErrorMessage(e, 'No se pudo cargar el resumen del mes')
  } finally {
    if (mine === seq) loading.value = false
  }
}

function move(delta: number) { month.value = shiftMonth(month.value, delta) }

const text = computed(() => (statement.value ? statementText(statement.value, commerce.value?.name) : ''))
const whatsappUrl = computed(() => `https://wa.me/?text=${encodeURIComponent(text.value)}`)

async function copy() {
  try {
    await navigator.clipboard.writeText(text.value)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch { /* sin permiso de portapapeles: queda el botón de WhatsApp */ }
}

watch(month, load)
onMounted(load)
</script>
