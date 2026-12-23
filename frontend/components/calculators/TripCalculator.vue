<template>
  <div class="grid gap-6 lg:grid-cols-2">
    <form class="space-y-5 rounded-2xl border border-gray-200 bg-white p-5" @submit.prevent>
      <div v-for="group in groups" :key="group.title">
        <h3 class="text-sm font-bold text-gray-900">
          {{ group.title }}
          <span v-if="group.note" class="font-normal text-gray-500">{{ group.note }}</span>
        </h3>
        <div class="mt-2 grid grid-cols-2 gap-3">
          <label v-for="f in group.fields" :key="f.key" class="text-xs font-semibold text-gray-600">
            <span class="block mb-1">{{ f.label }}</span>
            <input v-model="form[f.key]" class="input-field" inputmode="decimal" :placeholder="f.hint">
          </label>
        </div>
      </div>
      <label class="block text-xs font-semibold text-gray-600">
        <span class="block mb-1">Tasa Bs por dólar <span class="font-normal text-gray-400">(opcional, para ver también en bolívares)</span></span>
        <input v-model="form.rate" class="input-field" inputmode="decimal" placeholder="Ej. 45,50">
      </label>
    </form>

    <div class="space-y-4">
      <p v-if="!result.ok" class="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">{{ result.error }}</p>
      <template v-else>
        <div
          class="rounded-2xl border p-5"
          :class="result.profit >= 0 ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'"
        >
          <p class="text-xs font-semibold" :class="result.profit >= 0 ? 'text-green-800' : 'text-red-800'">
            {{ result.profit >= 0 ? 'Ganancia del viaje' : 'Pérdida del viaje' }}
          </p>
          <p class="text-4xl font-black" :class="result.profit >= 0 ? 'text-green-700' : 'text-red-700'">{{ usd(result.profit) }}</p>
          <p v-if="bs(result.profit)" class="text-xs text-gray-600">{{ bs(result.profit) }}</p>
          <p class="mt-1 text-sm text-gray-700">
            <template v-if="result.marginPct !== null">Margen de {{ result.marginPct }} % sobre lo vendido.</template>
            <template v-else>Sin ventas: no hay margen que calcular.</template>
          </p>
        </div>

        <dl class="grid grid-cols-2 gap-3 text-sm">
          <div class="rounded-xl bg-white border border-gray-200 p-3">
            <dt class="text-xs text-gray-500">Te llegan vendibles</dt>
            <dd class="font-bold text-gray-900">{{ result.soldKg }} kg</dd>
          </div>
          <div class="rounded-xl bg-white border border-gray-200 p-3">
            <dt class="text-xs text-gray-500">Costo puesto por kilo</dt>
            <dd class="font-bold text-gray-900">{{ usd(result.landedPerKg) }}</dd>
            <dd v-if="bs(result.landedPerKg)" class="text-xs text-gray-500">{{ bs(result.landedPerKg) }}</dd>
          </div>
          <div class="rounded-xl bg-white border border-gray-200 p-3">
            <dt class="text-xs text-gray-500">Gastas en total</dt>
            <dd class="font-bold text-gray-900">{{ usd(result.totalCost) }}</dd>
            <dd class="text-xs text-gray-500">{{ usd(result.productCost) }} producto + {{ usd(result.tripCost) }} viaje</dd>
          </div>
          <div class="rounded-xl bg-white border border-gray-200 p-3">
            <dt class="text-xs text-gray-500">Cobras</dt>
            <dd class="font-bold text-gray-900">{{ usd(result.revenue) }}</dd>
          </div>
        </dl>

        <div class="rounded-2xl border border-gray-200 bg-white p-4 space-y-2 text-sm">
          <h3 class="font-bold text-gray-900">Para decidir</h3>
          <p>
            <span class="text-gray-500">Precio mínimo para no perder:</span>
            <strong class="ml-1">{{ usd(result.breakEvenPricePerKg) }}/kg</strong>
          </p>
          <p v-if="result.suggestedPricePerKg !== null">
            <span class="text-gray-500">Precio para ganar {{ form.targetMarginPct || 0 }} %:</span>
            <strong class="ml-1">{{ usd(result.suggestedPricePerKg) }}/kg</strong>
            <span v-if="bs(result.suggestedPricePerKg)" class="ml-1 text-xs text-gray-500">({{ bs(result.suggestedPricePerKg) }})</span>
          </p>
          <p>
            <span class="text-gray-500">Lote mínimo rentable:</span>
            <strong v-if="result.breakEvenKg !== null" class="ml-1">{{ result.breakEvenKg }} kg</strong>
            <strong v-else class="ml-1 text-red-700">con este precio no alcanza: sube el precio o baja la merma</strong>
          </p>
          <p v-if="result.breakEvenKg !== null" class="text-xs text-gray-500">
            Es lo que debes juntar en encargos antes de salir de viaje. Con menos de eso, pierdes dinero.
          </p>
        </div>

        <div class="rounded-2xl border border-gray-200 bg-white p-4">
          <h3 class="text-sm font-bold text-gray-900">Si sale peor</h3>
          <ul class="mt-2 divide-y divide-gray-100 text-sm">
            <li v-for="s in result.scenarios" :key="s.label" class="flex items-center justify-between py-1.5">
              <span class="text-gray-700">{{ s.label }}</span>
              <strong :class="s.profit >= 0 ? 'text-green-700' : 'text-red-700'">{{ usd(s.profit) }}</strong>
            </li>
          </ul>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { usePersistedForm } from '~/composables/ui/usePersistedForm'
import { bsOf, usd } from '~/utils/calcFormat'
import { computeTrip, parseNum, type TripInput } from '~/utils/tradeCalc'

type Key = keyof TripInput
interface Field { key: Key; label: string; hint: string }

const groups: { title: string; note?: string; fields: Field[] }[] = [
  {
    title: 'Lo que compras',
    fields: [
      { key: 'purchaseKg', label: 'Kilos que compras', hint: 'Ej. 400' },
      { key: 'originPricePerKg', label: 'Precio en origen ($/kg)', hint: 'Ej. 5' },
      { key: 'shrinkPct', label: 'Merma (%)', hint: 'Ej. 5' },
    ],
  },
  {
    title: 'Costos del viaje',
    note: '(en total, no por kilo)',
    fields: [
      { key: 'freight', label: 'Flete ($)', hint: 'Ej. 200' },
      { key: 'ice', label: 'Hielo ($)', hint: 'Ej. 60' },
      { key: 'fuelTolls', label: 'Combustible y peajes ($)', hint: 'Ej. 30' },
      { key: 'labor', label: 'Ayudante o chofer ($)', hint: 'Ej. 10' },
      { key: 'other', label: 'Otros ($)', hint: '0' },
    ],
  },
  {
    title: 'Lo que vendes',
    fields: [
      { key: 'sellPricePerKg', label: 'Precio de venta ($/kg)', hint: 'Ej. 8' },
      { key: 'sellThroughPct', label: 'Cuánto esperas vender (%)', hint: 'Ej. 100' },
      { key: 'commissionPct', label: 'Comisión de cobro (%)', hint: '0' },
      { key: 'targetMarginPct', label: 'Margen que buscas (%)', hint: 'Ej. 20' },
    ],
  },
]

const KEYS = groups.flatMap(g => g.fields.map(f => f.key))
// Estos pueden quedar vacíos: cuentan como 0.
const BLANK_IS_ZERO: Key[] = ['freight', 'ice', 'fuelTolls', 'labor', 'other', 'commissionPct']

// Texto en pantalla: se convierte a número al calcular, así «1,5» funciona.
const form = usePersistedForm('trip', {
  purchaseKg: '', originPricePerKg: '', shrinkPct: '5',
  freight: '', ice: '', fuelTolls: '', labor: '', other: '',
  sellPricePerKg: '', sellThroughPct: '100', commissionPct: '0', targetMarginPct: '20',
  rate: '',
} as Record<Key | 'rate', string>)

const rate = computed(() => parseNum(form.rate))
const bs = (n: number) => bsOf(n, rate.value)

const result = computed(() => {
  const input = {} as TripInput
  for (const k of KEYS) {
    const text = (form[k] ?? '').trim()
    input[k] = text === '' && BLANK_IS_ZERO.includes(k) ? 0 : (parseNum(text) ?? Number.NaN)
  }
  return computeTrip(input)
})
</script>
