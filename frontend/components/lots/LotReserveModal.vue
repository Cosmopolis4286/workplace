<template>
  <LotDialog :is-open="isOpen" title="Reservar kilos" :subtitle="lot?.title" :error="error" @close="$emit('close')">
    <form v-if="lot" class="space-y-3" @submit.prevent="submit">
      <div v-for="p in lot.products" :key="p.id" class="rounded-xl border border-gray-200 p-3">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <p class="font-medium text-gray-900 truncate">{{ p.name }}</p>
            <p class="text-xs text-gray-500">{{ PRESENTATION_LABEL[p.presentation] }} · mínimo {{ formatKg(p.minOrderKg) }}</p>
          </div>
          <p class="font-bold text-gray-900 whitespace-nowrap">{{ money(p.pricePerKg, p.currencyCode) }}/kg</p>
        </div>
        <input
          v-model="kg[p.id]" inputmode="decimal" class="input-field mt-2"
          :aria-label="`Kilos de ${p.name}`" placeholder="Kilos que quieres (vacío = ninguno)"
        >
      </div>

      <textarea v-model="notes" rows="2" maxlength="300" class="input-field" placeholder="Nota para el organizador (opcional)" />

      <div class="rounded-xl bg-gray-50 p-3 text-sm space-y-1">
        <p class="flex justify-between"><span class="text-gray-500">Total</span><strong>{{ money(total, currency) }}</strong></p>
        <p v-if="lot.depositPct > 0" class="flex justify-between">
          <span class="text-gray-500">Adelanto ({{ lot.depositPct }} %)</span><strong>{{ money(deposit, currency) }}</strong>
        </p>
      </div>
      <p class="text-xs text-gray-500">
        Reservar no cobra nada en WorkPlace. El adelanto y el saldo se pagan directo al organizador
        (Pago Móvil o transferencia); él te dirá cómo y confirmará cuando lo reciba.
      </p>

      <div class="flex justify-end gap-3 pt-1">
        <button type="button" class="btn-secondary text-sm" @click="$emit('close')">Cancelar</button>
        <button type="submit" class="btn-primary text-sm" :disabled="saving || !items.length">
          {{ saving ? 'Reservando…' : 'Confirmar reserva' }}
        </button>
      </div>
    </form>
  </LotDialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import LotDialog from './LotDialog.vue'
import { usePreorderLots, type Lot } from '~/composables/commerce/usePreorderLots'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { depositOf, formatKg, linesTotal, PRESENTATION_LABEL } from '~/utils/preorderLots'
import { parseNum } from '~/utils/tradeCalc'
import { money } from '~/utils/lotMoney'

const props = defineProps<{ isOpen: boolean; lot: Lot | null }>()
const emit = defineEmits<{ close: []; reserved: [] }>()

const { reserve } = usePreorderLots()
const kg = reactive<Record<string, string>>({})
const notes = ref('')
const saving = ref(false)
const error = ref<string | null>(null)

// Si ya reservó antes, arranca con sus kilos: reservar de nuevo los reemplaza.
watch(() => [props.isOpen, props.lot?.id], () => {
  if (!props.isOpen || !props.lot) return
  for (const k of Object.keys(kg)) delete kg[k]
  for (const i of props.lot.myOrder?.items ?? []) kg[i.productId] = String(i.requestedKg)
  notes.value = props.lot.myOrder?.notes ?? ''
  error.value = null
})

const items = computed(() =>
  (props.lot?.products ?? [])
    .map(p => ({ product: p, kg: parseNum(kg[p.id]) ?? 0 }))
    .filter(i => i.kg > 0),
)
const currency = computed(() => props.lot?.products[0]?.currencyCode ?? 'USD')
const total = computed(() => linesTotal(items.value.map(i => ({ kg: i.kg, unitPrice: i.product.pricePerKg }))))
const deposit = computed(() => depositOf(total.value, props.lot?.depositPct ?? 0))

async function submit() {
  if (!props.lot || !items.value.length) return
  saving.value = true
  error.value = null
  try {
    await reserve(props.lot.id, items.value.map(i => ({ productId: i.product.id, kg: i.kg })), notes.value.trim() || undefined)
    emit('reserved')
    emit('close')
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo reservar')
  } finally {
    saving.value = false
  }
}
</script>
