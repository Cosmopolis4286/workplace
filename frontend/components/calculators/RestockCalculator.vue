<template>
  <div class="space-y-6">
    <form class="space-y-4 rounded-2xl border border-gray-200 bg-white p-5" @submit.prevent>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-sm font-bold text-gray-900">Tu proveedor y tus tiempos</h3>
        <button type="button" class="text-sm font-semibold text-primary-700 hover:underline disabled:opacity-50" :disabled="loadingRestock" @click="loadFromStore">
          {{ loadingRestock ? 'Cargando…' : 'Cargar lo que está por reponer' }}
        </button>
      </div>
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Días que tarda en llegar</span>
          <input v-model="form.leadDays" class="input-field" inputmode="decimal" placeholder="Ej. 2">
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Quedar surtido para (días)</span>
          <input v-model="form.coverageDays" class="input-field" inputmode="decimal" placeholder="Ej. 7">
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Colchón extra (%)</span>
          <input v-model="form.safetyPct" class="input-field" inputmode="decimal" placeholder="Ej. 20">
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Proveedor <span class="font-normal text-gray-400">(para el mensaje)</span></span>
          <input v-model="form.supplier" class="input-field" maxlength="60" placeholder="Ej. Don Luis">
        </label>
      </div>

      <div v-for="(row, i) in form.rows" :key="i" class="grid grid-cols-12 gap-2 items-end border-t border-gray-100 pt-3">
        <label class="col-span-12 sm:col-span-4 text-xs font-semibold text-gray-600">
          <span class="block mb-1">{{ i === 0 ? 'Producto' : `Producto ${i + 1}` }}</span>
          <input v-model="row.name" class="input-field" maxlength="80" placeholder="Ej. Harina 1 kg">
        </label>
        <label v-for="f in rowFields" :key="f.key" class="col-span-4 sm:col-span-2 lg:col-span-1 text-xs font-semibold text-gray-600" :class="f.cls">
          <span class="block mb-1">{{ f.label }}</span>
          <input v-model="row[f.key]" class="input-field" inputmode="decimal" :placeholder="f.hint">
        </label>
        <button
          v-if="form.rows.length > 1"
          type="button"
          class="col-span-4 sm:col-span-1 pb-2 text-sm font-semibold text-red-600 hover:underline"
          :aria-label="`Quitar producto ${i + 1}`"
          @click="form.rows.splice(i, 1)"
        >
          Quitar
        </button>
      </div>
      <button v-if="form.rows.length < 60" type="button" class="text-sm font-semibold text-primary-700 hover:underline" @click="addRow">
        + Agregar producto
      </button>
      <label class="block text-xs font-semibold text-gray-600 max-w-xs">
        <span class="block mb-1">Tasa Bs por dólar <span class="font-normal text-gray-400">(opcional)</span></span>
        <input v-model="form.rate" class="input-field" inputmode="decimal" placeholder="Ej. 45,50">
      </label>
    </form>

    <section class="rounded-2xl border border-gray-200 bg-white p-5 space-y-3">
      <h3 class="text-sm font-bold text-gray-900">Qué pedir</h3>
      <p v-if="!computed_.length" class="text-sm text-gray-500">Llena al menos un producto con su stock y lo que vendes por día.</p>
      <ul class="divide-y divide-gray-100">
        <li v-for="(r, i) in computed_" :key="i" class="py-2.5 text-sm">
          <p v-if="!r.res.ok" class="text-amber-700">{{ r.name || `Producto ${i + 1}` }}: {{ r.res.error }}</p>
          <div v-else class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="font-semibold text-gray-900 truncate">{{ r.res.name || `Producto ${i + 1}` }}</p>
              <p class="text-xs text-gray-500">
                <template v-if="r.res.daysLeft !== null">Te alcanza para {{ r.res.daysLeft }} {{ r.res.daysLeft === 1 ? 'día' : 'días' }}. </template>
                <template v-else>No lo vendes: no hace falta pedir. </template>
                <span v-if="r.res.orderNow" class="font-semibold text-red-700">Pide ya.</span>
                <span v-else-if="r.res.orderInDays !== null && r.res.orderQty > 0">Pide dentro de {{ r.res.orderInDays }} {{ r.res.orderInDays === 1 ? 'día' : 'días' }}.</span>
                <span v-else-if="r.res.orderQty === 0 && r.res.daysLeft !== null">Todavía no.</span>
              </p>
            </div>
            <div class="text-right whitespace-nowrap">
              <p class="font-bold text-gray-900">{{ r.res.orderQty }} <span class="text-xs font-normal text-gray-500">a pedir</span></p>
              <p class="text-xs text-gray-500">{{ usd(r.res.orderCost) }}</p>
            </div>
          </div>
        </li>
      </ul>
      <div v-if="total > 0" class="flex items-center justify-between border-t border-gray-100 pt-3">
        <p class="text-lg font-black text-gray-900">Total: {{ usd(total) }} <span v-if="bs(total)" class="text-xs font-normal text-gray-500">{{ bs(total) }}</span></p>
        <div class="flex gap-3">
          <a :href="whatsappUrl" target="_blank" rel="noopener noreferrer" class="btn-primary !py-2 !px-4 text-sm">Pedir por WhatsApp</a>
          <button type="button" class="btn-secondary !py-2 !px-4 text-sm" @click="copy">Copiar</button>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { usePurchases } from '~/composables/commerce/usePurchases'
import { usePersistedForm } from '~/composables/ui/usePersistedForm'
import { useToast } from '~/composables/ui/useToast'
import { bsOf, usd } from '~/utils/calcFormat'
import { computeRestock, parseNum, restockCalcMessage, type RestockOutput } from '~/utils/tradeCalc'

interface Row { name: string; stock: string; dailySales: string; unitCost: string; packSize: string }
const rowFields: { key: keyof Row; label: string; hint: string; cls?: string }[] = [
  { key: 'stock', label: 'Tienes', hint: '0' },
  { key: 'dailySales', label: 'Vendes/día', hint: 'Ej. 10' },
  { key: 'unitCost', label: 'Costo ($)', hint: '0.00' },
  { key: 'packSize', label: 'Caja de', hint: '1' },
]

const toast = useToast()
const emptyRow = (): Row => ({ name: '', stock: '', dailySales: '', unitCost: '', packSize: '1' })
const form = usePersistedForm('restock', {
  leadDays: '2', coverageDays: '7', safetyPct: '20', supplier: '', rate: '',
  rows: [emptyRow()],
})

const rate = computed(() => parseNum(form.rate))
const bs = (n: number) => bsOf(n, rate.value)
const addRow = () => form.rows.push(emptyRow())

const computed_ = computed(() => form.rows
  // Una fila sin nada escrito no estorba con errores.
  .filter(r => r.name.trim() || r.stock.trim() || r.dailySales.trim())
  .map(r => ({
    name: r.name,
    res: computeRestock({
      name: r.name.trim(),
      stock: parseNum(r.stock) ?? Number.NaN,
      dailySales: parseNum(r.dailySales) ?? Number.NaN,
      leadDays: parseNum(form.leadDays) ?? Number.NaN,
      coverageDays: parseNum(form.coverageDays) ?? Number.NaN,
      safetyPct: parseNum(form.safetyPct) ?? 0,
      packSize: parseNum(r.packSize) ?? 1,
      unitCost: parseNum(r.unitCost) ?? 0,
    }),
  })))

const okRows = computed(() => computed_.value.flatMap(r => (r.res.ok ? [r.res as RestockOutput] : [])))
const total = computed(() => Math.round(okRows.value.reduce((n, r) => n + r.orderCost, 0) * 100) / 100)
const message = computed(() => restockCalcMessage(okRows.value, { supplier: form.supplier, money: usd }))
const whatsappUrl = computed(() => `https://wa.me/?text=${encodeURIComponent(message.value)}`)

// Trae los productos que ya están en o bajo su mínimo (con su último costo en dólares).
const { restock, loadRestock, restockLoading: loadingRestock } = usePurchases()
async function loadFromStore() {
  await loadRestock()
  if (!restock.value.length) {
    toast.warning('No hay productos por reponer', 'Define el stock mínimo de tus productos en Inventario.')
    return
  }
  const known = new Set(form.rows.map(r => r.name.trim().toLowerCase()))
  const added = restock.value
    .filter(p => !known.has(p.name.trim().toLowerCase()))
    .map<Row>(p => ({
      name: p.name,
      stock: String(p.stock),
      dailySales: '',
      unitCost: p.lastPurchase && p.lastPurchase.currencyCode === 'USD' ? String(p.lastPurchase.unitCost) : '',
      packSize: '1',
    }))
  // La fila vacía inicial se reemplaza; las que ya escribiste se conservan.
  const kept = form.rows.filter(r => r.name.trim() || r.stock.trim() || r.dailySales.trim())
  form.rows.splice(0, form.rows.length, ...kept, ...added)
  if (!form.rows.length) form.rows.push(emptyRow())
  toast.success(`${added.length} producto(s) cargados`, 'Falta que escribas cuánto vendes por día de cada uno.')
}

async function copy() {
  try {
    await navigator.clipboard.writeText(message.value)
    toast.success('Pedido copiado')
  } catch {
    toast.error('No se pudo copiar', 'Selecciona el texto y cópialo a mano.')
  }
}
</script>
