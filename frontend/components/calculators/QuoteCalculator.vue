<template>
  <div class="grid gap-6 lg:grid-cols-2">
    <form class="space-y-4 rounded-2xl border border-gray-200 bg-white p-5" @submit.prevent>
      <h3 class="text-sm font-bold text-gray-900">Qué te piden</h3>
      <p class="text-xs text-gray-500">Pon lo que te cuesta cada cosa puesta en tu local; la calculadora le suma tu margen.</p>

      <div v-for="(line, i) in form.lines" :key="i" class="grid grid-cols-12 gap-2 items-end">
        <label class="col-span-12 sm:col-span-5 text-xs font-semibold text-gray-600">
          <span class="block mb-1">{{ i === 0 ? 'Artículo' : `Artículo ${i + 1}` }}</span>
          <input v-model="line.name" class="input-field" maxlength="80" placeholder="Ej. Cemento 42 kg">
        </label>
        <label class="col-span-5 sm:col-span-2 text-xs font-semibold text-gray-600">
          <span class="block mb-1">Cantidad</span>
          <input v-model="line.qty" class="input-field" inputmode="decimal" placeholder="1">
        </label>
        <label class="col-span-5 sm:col-span-4 text-xs font-semibold text-gray-600">
          <span class="block mb-1">Te cuesta c/u ($)</span>
          <input v-model="line.unitCost" class="input-field" inputmode="decimal" placeholder="0.00">
        </label>
        <button
          v-if="form.lines.length > 1"
          type="button"
          class="col-span-2 sm:col-span-1 pb-2 text-sm font-semibold text-red-600 hover:underline"
          :aria-label="`Quitar artículo ${i + 1}`"
          @click="form.lines.splice(i, 1)"
        >
          Quitar
        </button>
      </div>
      <button v-if="form.lines.length < 40" type="button" class="text-sm font-semibold text-primary-700 hover:underline" @click="addLine">
        + Agregar otro artículo
      </button>

      <div class="grid grid-cols-2 gap-3">
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Margen que quieres (%)</span>
          <input v-model="form.marginPct" class="input-field" inputmode="decimal" placeholder="Ej. 25">
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Descuento al cliente (%)</span>
          <input v-model="form.discountPct" class="input-field" inputmode="decimal" placeholder="0">
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Envío que le cobras ($)</span>
          <input v-model="form.delivery" class="input-field" inputmode="decimal" placeholder="0">
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Válida por (días)</span>
          <input v-model="form.validDays" class="input-field" inputmode="numeric" placeholder="3">
        </label>
      </div>
      <label class="block text-xs font-semibold text-gray-600">
        <span class="block mb-1">Nombre de tu negocio <span class="font-normal text-gray-400">(sale en el mensaje)</span></span>
        <input v-model="form.business" class="input-field" maxlength="60" placeholder="Ej. Ferretería Luz">
      </label>
      <label class="block text-xs font-semibold text-gray-600">
        <span class="block mb-1">Tasa Bs por dólar <span class="font-normal text-gray-400">(opcional)</span></span>
        <input v-model="form.rate" class="input-field" inputmode="decimal" placeholder="Ej. 45,50">
      </label>
    </form>

    <div class="space-y-4">
      <p v-if="!result.ok" class="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">{{ result.error }}</p>
      <template v-else>
        <div class="rounded-2xl border border-gray-200 bg-white p-5">
          <ul class="divide-y divide-gray-100 text-sm">
            <li v-for="(l, i) in result.lines" :key="i" class="flex items-start justify-between gap-3 py-2">
              <div class="min-w-0">
                <p class="font-semibold text-gray-900 truncate">{{ l.name }}</p>
                <p class="text-xs text-gray-500">{{ l.qty }} × {{ usd(l.unitPrice) }} <span class="text-gray-400">(te cuesta {{ usd(l.unitCost) }})</span></p>
              </div>
              <p class="font-bold text-gray-900 whitespace-nowrap">{{ usd(l.lineTotal) }}</p>
            </li>
          </ul>
          <dl class="mt-3 space-y-1 border-t border-gray-100 pt-3 text-sm">
            <div v-if="result.discount > 0" class="flex justify-between text-gray-600"><dt>Descuento</dt><dd>-{{ usd(result.discount) }}</dd></div>
            <div v-if="result.delivery > 0" class="flex justify-between text-gray-600"><dt>Envío</dt><dd>{{ usd(result.delivery) }}</dd></div>
            <div class="flex justify-between text-lg font-black text-gray-900"><dt>Total</dt><dd>{{ usd(result.total) }}</dd></div>
            <p v-if="bs(result.total)" class="text-right text-xs text-gray-500">{{ bs(result.total) }}</p>
          </dl>
        </div>

        <div class="rounded-2xl border p-4 text-sm" :class="result.profit > 0 ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'">
          <p class="font-bold" :class="result.profit > 0 ? 'text-green-800' : 'text-red-800'">
            Ganas {{ usd(result.profit) }}<template v-if="result.marginPct !== null"> ({{ result.marginPct }} %)</template>
          </p>
          <p class="text-xs text-gray-600">Después del descuento. El envío se asume que cubre su propio costo.</p>
        </div>

        <div class="rounded-2xl border border-gray-200 bg-white p-4 space-y-2">
          <h3 class="text-sm font-bold text-gray-900">Mensaje para el cliente</h3>
          <pre class="whitespace-pre-wrap rounded-xl bg-gray-50 p-3 text-xs text-gray-800">{{ message }}</pre>
          <div class="flex flex-wrap gap-3">
            <a :href="whatsappUrl" target="_blank" rel="noopener noreferrer" class="btn-primary !py-2 !px-4 text-sm">Enviar por WhatsApp</a>
            <button type="button" class="btn-secondary !py-2 !px-4 text-sm" @click="copy">Copiar</button>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { usePersistedForm } from '~/composables/ui/usePersistedForm'
import { useToast } from '~/composables/ui/useToast'
import { bsOf, usd } from '~/utils/calcFormat'
import { computeQuote, parseNum, quoteMessage } from '~/utils/tradeCalc'

const toast = useToast()
const emptyLine = () => ({ name: '', qty: '1', unitCost: '' })
const form = usePersistedForm('quote', {
  lines: [emptyLine()],
  marginPct: '25', discountPct: '0', delivery: '0', validDays: '3', business: '', rate: '',
})

const rate = computed(() => parseNum(form.rate))
const bs = (n: number) => bsOf(n, rate.value)
const addLine = () => form.lines.push(emptyLine())

const result = computed(() => computeQuote({
  lines: form.lines.map(l => ({
    name: l.name,
    qty: parseNum(l.qty) ?? Number.NaN,
    unitCost: parseNum(l.unitCost) ?? Number.NaN,
  })),
  marginPct: parseNum(form.marginPct) ?? Number.NaN,
  discountPct: parseNum(form.discountPct) ?? 0,
  delivery: parseNum(form.delivery) ?? 0,
}))

const message = computed(() => {
  const r = result.value
  if (!r.ok) return ''
  return quoteMessage(r, { business: form.business, validDays: parseNum(form.validDays) ?? 0, money: usd })
})
const whatsappUrl = computed(() => `https://wa.me/?text=${encodeURIComponent(message.value)}`)

async function copy() {
  try {
    await navigator.clipboard.writeText(message.value)
    toast.success('Mensaje copiado')
  } catch {
    toast.error('No se pudo copiar', 'Selecciona el texto y cópialo a mano.')
  }
}
</script>
