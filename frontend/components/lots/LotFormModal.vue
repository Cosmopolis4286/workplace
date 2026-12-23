<template>
  <LotDialog :is-open="isOpen" title="Nuevo lote" subtitle="Publica lo que vas a traer y junta los encargos antes de salir" :error="error" wide @close="$emit('close')">
    <form class="space-y-3" @submit.prevent="submit">
      <div class="grid sm:grid-cols-2 gap-3">
        <label class="text-xs font-semibold text-gray-600 sm:col-span-2">
          <span class="block mb-1">Título</span>
          <input v-model="f.title" required maxlength="120" class="input-field" placeholder="Ej. Camarón y pescado de Carúpano">
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">De dónde viene</span>
          <input v-model="f.origin" required maxlength="120" class="input-field" placeholder="Ej. Carúpano">
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Dónde se retira</span>
          <input v-model="f.pickupPoint" maxlength="200" class="input-field" placeholder="Ej. Frente a la plaza">
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Fecha de corte (último día para reservar)</span>
          <input v-model="f.cutoffAt" type="datetime-local" required class="input-field">
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Entrega estimada</span>
          <input v-model="f.deliveryAt" type="datetime-local" required class="input-field">
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Kilos mínimos para hacer el viaje</span>
          <input v-model="f.minKg" inputmode="decimal" required class="input-field" placeholder="Ej. 400">
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Kilos máximos (opcional)</span>
          <input v-model="f.maxKg" inputmode="decimal" class="input-field" placeholder="Ej. 800">
        </label>
        <label class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Adelanto que pides (%)</span>
          <input v-model="f.depositPct" inputmode="numeric" class="input-field" placeholder="0">
        </label>
        <label class="flex items-center gap-2 text-sm text-gray-700 sm:mt-6">
          <input v-model="f.requiresColdChain" type="checkbox" class="rounded"> Lleva cadena de frío
        </label>
        <label v-if="f.requiresColdChain" class="text-xs font-semibold text-gray-600">
          <span class="block mb-1">Temperatura máxima (°C)</span>
          <input v-model="f.maxTempC" inputmode="decimal" required class="input-field" placeholder="Ej. 4">
        </label>
        <label class="text-xs font-semibold text-gray-600 sm:col-span-2">
          <span class="block mb-1">Detalles (cómo pagar el adelanto, tallas, etc.)</span>
          <textarea v-model="f.description" rows="2" maxlength="1000" class="input-field" placeholder="Ej. Adelanto por Pago Móvil al 0414-…" />
        </label>
      </div>

      <div>
        <h3 class="text-sm font-bold text-gray-900">Productos</h3>
        <div v-for="(p, i) in f.products" :key="i" class="mt-2 grid grid-cols-12 gap-2 items-end">
          <input v-model="p.name" required maxlength="80" aria-label="Producto" class="input-field col-span-12 sm:col-span-4" placeholder="Producto">
          <select v-model="p.presentation" aria-label="Presentación" class="input-field col-span-6 sm:col-span-3">
            <option v-for="(label, key) in PRESENTATION_LABEL" :key="key" :value="key">{{ label }}</option>
          </select>
          <input v-model="p.pricePerKg" required inputmode="decimal" aria-label="Precio por kilo" class="input-field col-span-3 sm:col-span-2" placeholder="$/kg">
          <input v-model="p.minOrderKg" inputmode="decimal" aria-label="Pedido mínimo en kilos" class="input-field col-span-3 sm:col-span-2" placeholder="Mín. kg">
          <button v-if="f.products.length > 1" type="button" class="col-span-12 sm:col-span-1 text-sm text-red-600 hover:underline" @click="f.products.splice(i, 1)">Quitar</button>
        </div>
        <button v-if="f.products.length < 20" type="button" class="mt-2 text-sm font-semibold text-primary-700 hover:underline" @click="addProduct">+ Agregar producto</button>
      </div>

      <p class="text-xs text-gray-500">
        ¿No sabes cuántos kilos mínimos poner? Calcula el
        <NuxtLink to="/calculators?tab=trip" class="text-primary-700 underline">lote mínimo rentable de tu viaje</NuxtLink>.
        Los pagos van directo a ti; WorkPlace no guarda dinero.
      </p>

      <div class="flex justify-end gap-3">
        <button type="button" class="btn-secondary text-sm" @click="$emit('close')">Cancelar</button>
        <button type="submit" class="btn-primary text-sm" :disabled="saving">{{ saving ? 'Publicando…' : 'Publicar lote' }}</button>
      </div>
    </form>
  </LotDialog>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import LotDialog from './LotDialog.vue'
import { usePreorderLots, type CreateLotPayload } from '~/composables/commerce/usePreorderLots'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { PRESENTATION_LABEL, type Presentation } from '~/utils/preorderLots'
import { parseNum } from '~/utils/tradeCalc'

const props = defineProps<{ isOpen: boolean }>()
const emit = defineEmits<{ close: []; created: [] }>()

const { createLot } = usePreorderLots()
const emptyProduct = () => ({ name: '', presentation: 'WHOLE' as Presentation, pricePerKg: '', minOrderKg: '1' })
const blank = () => ({
  title: '', origin: '', pickupPoint: '', description: '', cutoffAt: '', deliveryAt: '',
  minKg: '', maxKg: '', depositPct: '0', requiresColdChain: false, maxTempC: '',
  products: [emptyProduct()],
})
const f = reactive(blank())
const saving = ref(false)
const error = ref<string | null>(null)

watch(() => props.isOpen, (open) => {
  if (open) { Object.assign(f, blank()); error.value = null }
})

const addProduct = () => f.products.push(emptyProduct())

async function submit() {
  const minKg = parseNum(f.minKg)
  if (minKg === null || minKg < 1) { error.value = 'Indica los kilos mínimos (1 o más).'; return }
  for (const p of f.products) {
    if (parseNum(p.pricePerKg) === null) { error.value = `Indica el precio por kilo de "${p.name || 'cada producto'}".`; return }
  }
  const payload: CreateLotPayload = {
    title: f.title.trim(),
    origin: f.origin.trim(),
    cutoffAt: new Date(f.cutoffAt).toISOString(),
    deliveryAt: new Date(f.deliveryAt).toISOString(),
    minKg,
    depositPct: Math.round(parseNum(f.depositPct) ?? 0),
    requiresColdChain: f.requiresColdChain,
    products: f.products.map(p => ({
      name: p.name.trim(),
      presentation: p.presentation,
      pricePerKg: parseNum(p.pricePerKg)!,
      minOrderKg: parseNum(p.minOrderKg) ?? 1,
    })),
  }
  if (f.description.trim()) payload.description = f.description.trim()
  if (f.pickupPoint.trim()) payload.pickupPoint = f.pickupPoint.trim()
  const maxKg = parseNum(f.maxKg)
  if (maxKg !== null) payload.maxKg = maxKg
  if (f.requiresColdChain) {
    const t = parseNum(f.maxTempC)
    if (t === null) { error.value = 'Indica la temperatura máxima.'; return }
    payload.maxTempC = t
  }
  saving.value = true
  error.value = null
  try {
    await createLot(payload)
    emit('created')
    emit('close')
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo crear el lote')
  } finally {
    saving.value = false
  }
}
</script>
