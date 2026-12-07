<template>
  <TransitionRoot appear :show="!!product" as="template">
    <Dialog as="div" @close="$emit('close')" class="relative z-50">
      <TransitionChild as="template" enter="duration-200 ease-out" enter-from="opacity-0" enter-to="opacity-100" leave="duration-150 ease-in" leave-from="opacity-100" leave-to="opacity-0">
        <div class="fixed inset-0 bg-black bg-opacity-30" />
      </TransitionChild>
      <div class="fixed inset-0 flex items-center justify-center p-4">
        <DialogPanel class="bg-white rounded-2xl p-6 shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
          <DialogTitle class="text-base font-semibold text-gray-900">Receta · {{ product?.name }}</DialogTitle>
          <p class="text-sm text-gray-500 mt-1 mb-4">
            Al vender este plato se descuentan estos insumos del inventario (en lugar de su propio stock).
            Sin insumos, el plato descuenta su propio stock como siempre.
          </p>

          <p v-if="loading" class="text-sm text-gray-400">Cargando…</p>
          <template v-else>
            <p v-if="error" class="mb-3 text-sm text-red-600">{{ error }}</p>

            <ul class="space-y-2 mb-3">
              <li v-for="(row, i) in rows" :key="row.ingredientProductId" class="flex items-center gap-2">
                <span class="flex-1 text-sm text-gray-800 truncate">
                  {{ row.name }} <span class="text-gray-400">({{ row.unit }}, stock {{ row.stock }})</span>
                </span>
                <input v-model.number="row.quantity" type="number" min="1" step="1" class="input w-24 text-sm" />
                <button class="text-gray-400 hover:text-red-600 text-sm" title="Quitar" @click="rows.splice(i, 1)">✕</button>
              </li>
              <li v-if="!rows.length" class="text-sm text-gray-400">Sin receta.</li>
            </ul>

            <select v-model="toAdd" class="input w-full text-sm mb-1" @change="addIngredient">
              <option value="">+ Agregar insumo…</option>
              <option v-for="p in available" :key="p.id" :value="p.id">{{ p.name }} ({{ p.unit }})</option>
            </select>

            <div v-if="rows.length && estimatedCost !== null" class="mt-3 rounded-lg bg-gray-50 p-3 text-sm">
              <p class="text-gray-700">
                Costo estimado: <strong>${{ estimatedCost.toFixed(2) }}</strong>
                <template v-if="Number(product?.price) > 0">
                  · Precio ${{ Number(product.price).toFixed(2) }}
                  · Margen <strong :class="margin < 0 ? 'text-red-600' : 'text-green-700'">{{ margin.toFixed(0) }}%</strong>
                </template>
              </p>
              <p v-if="!hasCosts" class="text-xs text-amber-600 mt-1">
                Algún insumo no tiene costo cargado; el estimado es parcial.
              </p>
              <button class="mt-2 text-xs text-primary-600 hover:underline" :disabled="saving" @click="applyCost">
                Usar como costo del plato
              </button>
            </div>

            <p v-if="rows.length" class="text-xs text-gray-500 mt-3">
              Alcanza para <strong>{{ producible }}</strong> {{ producible === 1 ? 'plato' : 'platos' }} con el stock actual.
            </p>
          </template>

          <div class="flex gap-3 justify-end mt-6">
            <button class="btn-secondary text-sm py-2" @click="$emit('close')">Cancelar</button>
            <button class="btn-primary text-sm py-2" :disabled="saving || loading" @click="save">
              {{ saving ? 'Guardando…' : 'Guardar receta' }}
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  </TransitionRoot>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { Dialog, DialogPanel, DialogTitle, TransitionChild, TransitionRoot } from '@headlessui/vue'

const props = defineProps({ product: Object })
const emit = defineEmits(['close', 'saved'])

const { get, put } = useApi()

const rows = ref([])
const candidates = ref([])
const toAdd = ref('')
const loading = ref(false)
const saving = ref(false)
const error = ref('')

const available = computed(() =>
  candidates.value.filter(
    p => p.id !== props.product?.id && !rows.value.some(r => r.ingredientProductId === p.id),
  ),
)

const estimatedCost = computed(() => {
  if (!rows.value.length) return null
  return Math.round(rows.value.reduce((a, r) => a + Number(r.cost || 0) * (r.quantity || 0), 0) * 100) / 100
})
const hasCosts = computed(() => rows.value.every(r => Number(r.cost) > 0))
const margin = computed(() => {
  const price = Number(props.product?.price) || 0
  return price > 0 && estimatedCost.value !== null ? ((price - estimatedCost.value) / price) * 100 : 0
})

async function applyCost() {
  saving.value = true
  error.value = ''
  try {
    await put(`/menu/products/${props.product.id}`, { cost: estimatedCost.value })
    emit('saved')
  } catch (e) {
    error.value = e?.data?.message || e?.message || 'No se pudo actualizar el costo'
  } finally {
    saving.value = false
  }
}

const producible = computed(() => {
  const valid = rows.value.filter(r => r.quantity >= 1)
  if (!valid.length) return 0
  return Math.min(...valid.map(r => Math.floor(r.stock / r.quantity)))
})

function addIngredient() {
  const p = candidates.value.find(c => c.id === toAdd.value)
  toAdd.value = ''
  if (!p) return
  rows.value.push({ ingredientProductId: p.id, name: p.name, unit: p.unit, stock: p.stock, cost: Number(p.cost || 0), quantity: 1 })
}

watch(() => props.product?.id, async (id) => {
  if (!id) return
  loading.value = true
  error.value = ''
  try {
    const [recipe, list] = await Promise.all([
      get(`/menu/products/${id}/recipe`),
      get('/menu/products/selector'),
    ])
    rows.value = recipe.items.map(i => ({
      ingredientProductId: i.ingredientProduct.id,
      name: i.ingredientProduct.name,
      unit: i.ingredientProduct.unit,
      stock: i.ingredientProduct.stock,
      cost: Number(i.ingredientProduct.cost),
      quantity: i.quantity,
    }))
    candidates.value = list
  } catch (e) {
    error.value = e?.data?.message || e?.message || 'No se pudo cargar la receta'
  } finally {
    loading.value = false
  }
}, { immediate: true })

async function save() {
  if (rows.value.some(r => !Number.isInteger(r.quantity) || r.quantity < 1)) {
    error.value = 'Cada cantidad debe ser un entero de 1 o más'
    return
  }
  saving.value = true
  error.value = ''
  try {
    await put(`/menu/products/${props.product.id}/recipe`, {
      items: rows.value.map(r => ({ ingredientProductId: r.ingredientProductId, quantity: r.quantity })),
    })
    emit('saved')
    emit('close')
  } catch (e) {
    const m = e?.data?.message
    error.value = (Array.isArray(m) ? m.join(', ') : m) || e?.message || 'No se pudo guardar la receta'
  } finally {
    saving.value = false
  }
}
</script>
