<template>
  <div class="space-y-5">
    <div class="flex items-center justify-between gap-3">
      <div class="min-w-0">
        <h3 class="text-lg font-bold text-gray-900 break-words">Catálogo de {{ commerceName }}</h3>
        <p class="text-sm text-gray-500">
          Cada cambio queda registrado a tu nombre y el dueño puede verlo. No puedes tocar dinero, pedidos ni su cuenta.
        </p>
      </div>
      <button class="text-sm font-semibold text-gray-500 hover:text-gray-800 whitespace-nowrap" @click="$emit('close')">Cerrar</button>
    </div>

    <div v-if="loading" class="text-sm text-gray-400 py-6 text-center">Cargando catálogo…</div>

    <template v-else>
      <!-- Categorías -->
      <div class="rounded-xl border border-gray-200 p-4 space-y-3">
        <p class="text-sm font-semibold text-gray-700">Categorías</p>
        <div v-if="categories.length" class="flex flex-wrap gap-2">
          <span v-for="c in categories" :key="c.id" class="px-3 py-1 rounded-full bg-gray-100 text-sm text-gray-700">{{ c.name }}</span>
        </div>
        <p v-else class="text-sm text-amber-700">Crea al menos una categoría para poder agregar productos.</p>
        <form class="flex gap-2" @submit.prevent="addCategory">
          <input v-model="newCategory" class="input-field !py-2" maxlength="60" placeholder="Nueva categoría, p. ej. Víveres" />
          <button class="btn-secondary !py-2 !px-4 whitespace-nowrap" :disabled="busy || !newCategory.trim()">Agregar</button>
        </form>
      </div>

      <!-- Producto nuevo -->
      <form v-if="categories.length" class="rounded-xl border border-gray-200 p-4 space-y-3" @submit.prevent="addProduct">
        <p class="text-sm font-semibold text-gray-700">Agregar producto</p>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input v-model="form.name" class="input-field !py-2 sm:col-span-2" maxlength="120" placeholder="Nombre" required />
          <input v-model="form.price" class="input-field !py-2" inputmode="decimal" placeholder="Precio (USD)" required />
          <input v-model.number="form.stock" class="input-field !py-2" type="number" min="0" placeholder="Existencias" />
          <select v-model="form.categoryId" class="input-field !py-2 sm:col-span-2" required>
            <option v-for="c in categories" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
        </div>
        <button class="btn-primary !py-2 !px-5" :disabled="busy">Agregar producto</button>
      </form>

      <!-- Productos -->
      <div v-if="products.length" class="divide-y divide-gray-100 rounded-xl border border-gray-200">
        <div v-for="p in products" :key="p.id" class="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <div class="min-w-0 flex-1">
            <p class="font-semibold text-gray-900 truncate">{{ p.name }}</p>
            <p class="text-xs" :class="p.status === 'UNAVAILABLE' ? 'text-gray-400' : 'text-green-700'">
              {{ p.status === 'UNAVAILABLE' ? 'Pausado' : p.status === 'OUT_OF_STOCK' ? 'Agotado' : p.status === 'LOW_STOCK' ? 'Pocas existencias' : 'Disponible' }}
            </p>
          </div>
          <label class="text-xs text-gray-500">
            Precio
            <input
              :value="p.price"
              class="input-field !py-1.5 !w-24 block"
              inputmode="decimal"
              @change="changePrice(p, ($event.target as HTMLInputElement).value)"
            />
          </label>
          <div class="text-xs text-gray-500">
            Existencias
            <div class="flex items-center gap-1 mt-0.5">
              <button class="w-8 h-8 rounded-lg border border-gray-200 font-bold" :disabled="busy || p.stock <= 0" @click="adjust(p, 'subtract', 1)">−</button>
              <input
                :value="p.stock"
                class="input-field !py-1.5 !w-16 text-center"
                type="number"
                min="0"
                @change="setStock(p, ($event.target as HTMLInputElement).value)"
              />
              <button class="w-8 h-8 rounded-lg border border-gray-200 font-bold" :disabled="busy" @click="adjust(p, 'add', 1)">+</button>
            </div>
          </div>
          <button class="text-sm font-semibold text-gray-600 hover:text-gray-900 whitespace-nowrap" :disabled="busy" @click="toggle(p)">
            {{ p.status === 'UNAVAILABLE' ? 'Reactivar' : 'Pausar' }}
          </button>
        </div>
      </div>
      <p v-else-if="categories.length" class="text-sm text-gray-400 text-center py-4">Aún no hay productos.</p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { useToast } from '~/composables/ui/useToast'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { parsePrice } from '~/utils/promoter'

interface Category { id: string; name: string }
interface Product { id: string; name: string; price: number; stock: number; status: string }

const props = defineProps<{ commerceId: string; commerceName: string }>()
defineEmits<{ close: [] }>()

const { get, post, put, patch } = useApi()
const toast = useToast()
const base = `/promoters/commerces/${props.commerceId}/catalog`

const loading = ref(true)
const busy = ref(false)
const categories = ref<Category[]>([])
const products = ref<Product[]>([])
const newCategory = ref('')
const form = reactive({ name: '', price: '', stock: 0, categoryId: '' })

async function load() {
  try {
    const res = await get<{ categories: Category[]; products: { data: Product[] } }>(`${base}?limit=100`)
    categories.value = res.categories
    products.value = res.products.data
    if (!form.categoryId && categories.value[0]) form.categoryId = categories.value[0].id
  } catch (err) {
    toast.error('No pudimos cargar el catálogo', getApiErrorMessage(err, 'Revisa que tu autorización siga vigente'))
  } finally {
    loading.value = false
  }
}

// Una sola operación a la vez y siempre se vuelve a leer el catálogo: así la
// pantalla muestra lo que de verdad quedó guardado, no lo que se intentó.
async function run(action: () => Promise<unknown>, okMessage: string) {
  if (busy.value) return
  busy.value = true
  try {
    await action()
    toast.success(okMessage)
  } catch (err) {
    toast.error('No se pudo guardar', getApiErrorMessage(err, 'Inténtalo de nuevo'))
  } finally {
    await load()
    busy.value = false
  }
}

const addCategory = () =>
  run(async () => {
    await post(`${base}/categories`, { name: newCategory.value.trim() })
    newCategory.value = ''
  }, 'Categoría creada')

const addProduct = () => {
  const price = parsePrice(form.price)
  if (price === null) return toast.error('Precio no válido', 'Escribe un número, por ejemplo 2.50')
  return run(async () => {
    await post(`${base}/products`, {
      name: form.name.trim(),
      price,
      stock: Math.max(0, Math.floor(form.stock || 0)),
      categoryId: form.categoryId,
    })
    form.name = ''
    form.price = ''
    form.stock = 0
  }, 'Producto agregado')
}

const changePrice = (p: Product, raw: string) => {
  const price = parsePrice(raw)
  if (price === null) {
    toast.error('Precio no válido', 'Escribe un número, por ejemplo 2.50')
    return load()
  }
  if (price === p.price) return
  return run(() => put(`${base}/products/${p.id}`, { price }), 'Precio actualizado')
}

const adjust = (p: Product, type: 'add' | 'subtract', quantity: number) =>
  run(() => patch(`${base}/products/${p.id}/stock`, { type, quantity }), 'Existencias actualizadas')

const setStock = (p: Product, raw: string) => {
  const quantity = Math.floor(Number(raw))
  if (!Number.isFinite(quantity) || quantity < 0) return load()
  if (quantity === p.stock) return
  return run(() => patch(`${base}/products/${p.id}/stock`, { type: 'set', quantity }), 'Existencias actualizadas')
}

const toggle = (p: Product) =>
  run(() => patch(`${base}/products/${p.id}/toggle-status`, {}), p.status === 'UNAVAILABLE' ? 'Producto reactivado' : 'Producto pausado')

onMounted(load)
</script>
