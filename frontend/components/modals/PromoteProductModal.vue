<template>
  <Teleport to="body">
    <div v-if="isOpen && product" class="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div class="absolute inset-0 bg-black/40" @click="!buying && $emit('close')" />
      <div class="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <h3 class="text-base font-semibold text-gray-900">Patrocinar «{{ product.name }}»</h3>
        <p class="mt-1 text-sm text-gray-500">
          Aparece destacado con la etiqueta «Patrocinado» arriba de las búsquedas que coinciden con este producto,
          mientras tu tienda esté abierta.
        </p>

        <div v-if="loading" class="mt-5 h-24 animate-pulse rounded-xl bg-gray-100" />

        <template v-else-if="quote">
          <p
            v-if="!quote.canPurchase"
            class="mt-5 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800"
          >
            Solo el dueño del comercio puede patrocinar productos.
          </p>
          <p
            v-else-if="!quote.includedInPlan && !quote.creditsEnabled"
            class="mt-5 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800"
          >
            Patrocinar no está disponible con tu plan actual.
          </p>

          <template v-else>
            <p v-if="quote.includedInPlan" class="mt-5 rounded-xl bg-green-50 px-3 py-2 text-sm text-green-800">
              Tu plan incluye el patrocinio de productos: no gastas créditos.
            </p>
            <p v-else class="mt-5 text-sm text-gray-600">
              Tu saldo: <strong class="text-gray-900">{{ formatCredits(quote.balance) }} créditos</strong>
            </p>

            <fieldset class="mt-3 grid grid-cols-3 gap-2">
              <legend class="sr-only">Duración</legend>
              <label
                v-for="option in quote.options"
                :key="option.days"
                class="cursor-pointer rounded-xl border px-2 py-3 text-center text-sm transition-colors"
                :class="days === option.days ? 'border-workplace-red bg-red-50 text-gray-900' : 'border-gray-200 text-gray-600 hover:border-gray-300'"
              >
                <input v-model="days" type="radio" class="sr-only" :value="option.days">
                <span class="block font-semibold">{{ option.days }} días</span>
                <span class="block text-xs text-gray-500">
                  {{ option.credits === 0 ? 'Incluido' : `${formatCredits(option.credits)} créditos` }}
                </span>
              </label>
            </fieldset>

            <p v-if="notEnough" class="mt-3 text-xs text-red-600">
              No te alcanzan los créditos para esta duración.
            </p>
          </template>
        </template>

        <p v-if="error" class="mt-3 text-xs text-red-600">{{ error }}</p>

        <div class="mt-6 flex gap-3">
          <button class="btn-secondary flex-1" :disabled="buying" @click="$emit('close')">Cerrar</button>
          <button
            class="flex-1 rounded-xl bg-workplace-red px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-60"
            :disabled="!canBuy"
            @click="buy"
          >
            {{ buying ? 'Procesando...' : 'Patrocinar' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'

// Compra de un puesto patrocinado en /search para un producto: se paga con
// créditos de uso o sale incluido si el plan del comercio lo trae.
interface Quote {
  canPurchase: boolean
  includedInPlan: boolean
  creditsEnabled: boolean
  balance: number
  maxActive: number
  options: { days: number; credits: number }[]
}

const props = defineProps<{
  isOpen: boolean
  product: { id: string; name: string } | null
}>()
const emit = defineEmits<{ close: []; purchased: [] }>()

const { get, post } = useApi()
const toast = useToast()

const quote = ref<Quote | null>(null)
const loading = ref(false)
const buying = ref(false)
const error = ref('')
const days = ref(7)

function formatCredits(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2)
}

const selected = computed(() => quote.value?.options.find(o => o.days === days.value) ?? null)
const notEnough = computed(() =>
  !!quote.value && !quote.value.includedInPlan && !!selected.value && quote.value.balance < selected.value.credits,
)
const canBuy = computed(() =>
  !!quote.value?.canPurchase
  && (quote.value.includedInPlan || quote.value.creditsEnabled)
  && !!selected.value
  && !notEnough.value
  && !buying.value,
)

watch(() => [props.isOpen, props.product?.id] as const, async ([open]) => {
  if (!open) return
  error.value = ''
  quote.value = null
  loading.value = true
  try {
    const res = await get<{ data: Quote }>('/catalog/sponsored/quote')
    quote.value = res.data
    if (!res.data.options.some(o => o.days === days.value)) days.value = res.data.options[0]?.days ?? 7
  }
  catch (e: unknown) {
    error.value = getApiErrorMessage(e, 'No se pudo cargar el precio')
  }
  finally {
    loading.value = false
  }
}, { immediate: true })

async function buy() {
  if (!props.product || !canBuy.value) return
  buying.value = true
  error.value = ''
  try {
    await post('/catalog/sponsored', { productId: props.product.id, days: days.value })
    toast.success('Producto patrocinado', `«${props.product.name}» aparecerá destacado en las búsquedas.`)
    emit('purchased')
    emit('close')
  }
  catch (e: unknown) {
    error.value = getApiErrorMessage(e, 'No se pudo patrocinar el producto')
  }
  finally {
    buying.value = false
  }
}
</script>
