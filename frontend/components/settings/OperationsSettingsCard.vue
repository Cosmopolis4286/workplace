<template>
  <div class="card-premium p-6">
    <div class="flex items-center mb-6">
      <div class="p-3 bg-gradient-to-br from-orange-500 to-orange-600 rounded-xl shadow-lg mr-3">
        <ClockIcon class="h-6 w-6 text-white" />
      </div>
      <h3 class="text-xl font-bold text-gray-900">{{ showTimes ? 'Operaciones y envío' : 'Envío y retiro' }}</h3>
    </div>
    <div class="space-y-5">
      <!-- Tiempos de cocina: solo comida; un comercio de víveres no los usa. -->
      <div v-if="showTimes" class="grid grid-cols-2 gap-4">
        <div>
          <label class="block text-sm font-semibold text-gray-700 mb-2">Tiempo Prep. (min)</label>
          <input v-model.number="form.avgPrepTime" type="number" min="1" class="input-field">
        </div>
        <div>
          <label class="block text-sm font-semibold text-gray-700 mb-2">Tiempo Entrega (min)</label>
          <input v-model.number="form.avgDeliveryTime" type="number" min="1" class="input-field">
        </div>
      </div>
      <!-- Zonas de entrega del catálogo: el comprador elige una al pedir. -->
      <div>
        <div class="flex items-center justify-between mb-2">
          <label class="text-sm font-semibold text-gray-700">Zonas de entrega</label>
          <button type="button" class="text-xs font-semibold text-orange-600 hover:underline" :disabled="form.deliveryZones.length >= 15" @click="addZone">
            + Agregar zona
          </button>
        </div>
        <p class="text-xs text-gray-500 mb-2">
          Ej.: El Triunfo, Sierra Imataca, San Félix / Puerto Ordaz. Ajusta el costo cuando cambie el combustible.
          Sin zonas, el envío se acuerda por el chat.
        </p>
        <!-- El ancho va en el contenedor: .input-field fuerza w-full y, con
             el ancho en el propio input, el nombre quedaba aplastado. -->
        <div v-for="(zone, i) in form.deliveryZones" :key="i" class="flex items-center gap-2 mb-2">
          <div class="min-w-0 flex-1">
            <input v-model="zone.name" type="text" maxlength="60" placeholder="Nombre de la zona" :aria-label="`Zona ${i + 1}: nombre`" class="input-field">
          </div>
          <div class="w-28 flex-shrink-0">
            <input v-model.number="zone.fee" type="number" min="0" step="0.01" placeholder="Costo" :aria-label="`Zona ${i + 1}: costo`" class="input-field">
          </div>
          <button type="button" class="flex-shrink-0 px-2 text-gray-400 hover:text-red-500" aria-label="Quitar zona" @click="form.deliveryZones.splice(i, 1)">✕</button>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-4">
        <div>
          <label class="block text-sm font-semibold text-gray-700 mb-2">Envío gratis desde</label>
          <input v-model.number="form.freeDeliveryMinimum" type="number" min="0" step="0.01" class="input-field">
          <p class="text-[11px] text-gray-400 mt-1">0 = nunca gratis.</p>
        </div>
        <label class="flex items-center gap-2 text-sm text-gray-700 mt-7 cursor-pointer">
          <input v-model="form.pickupEnabled" type="checkbox" class="rounded border-gray-300 text-orange-600 focus:ring-orange-500">
          Ofrezco retiro en el local
        </label>
      </div>
      <!-- Sin repartidor propio: la plataforma consigue uno con la tarifa de la zona. -->
      <label class="flex items-start gap-2 rounded-xl border border-gray-200 p-3 text-sm text-gray-700 cursor-pointer">
        <input v-model="form.platformDelivery" type="checkbox" class="mt-0.5 rounded border-gray-300 text-orange-600 focus:ring-orange-500">
        <span>
          <strong>No tengo repartidor: usar los de WorkPlace</strong>
          <span class="block text-xs text-gray-500 mt-0.5">
            Cuando el pedido esté por salir, pides un repartidor con un toque y lo toma uno aprobado. Lo que cobra es la tarifa de la zona (ya va en el pedido del cliente); si el envío es gratis, la cubres tú. Necesitas al menos una zona con tarifa.
          </span>
        </span>
      </label>
      <!-- Tarjeta de sellos: fideliza a quien ya te compró por el catálogo. -->
      <div class="rounded-xl border border-gray-200 p-3">
        <label class="flex items-start gap-2 text-sm text-gray-700 cursor-pointer">
          <input v-model="form.loyaltyEnabled" type="checkbox" class="mt-0.5 rounded border-gray-300 text-orange-600 focus:ring-orange-500">
          <span>
            <strong>🎟️ Tarjeta de sellos</strong>
            <span class="block text-xs text-gray-500 mt-0.5">
              Cada pedido de catálogo completado suma un sello al cliente. Al juntar los sellos canjea un premio en su siguiente pedido y la tarjeta vuelve a empezar.
            </span>
          </span>
        </label>
        <div v-if="form.loyaltyEnabled" class="mt-3 grid grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-semibold text-gray-700 mb-1">Sellos</label>
            <input v-model.number="form.loyaltyStampsRequired" type="number" min="3" max="30" step="1" class="input-field">
          </div>
          <div class="col-span-2">
            <label class="block text-xs font-semibold text-gray-700 mb-1">Premio</label>
            <input v-model="form.loyaltyReward" type="text" maxlength="80" placeholder="Ej.: Un café gratis" class="input-field">
          </div>
          <p class="col-span-3 text-[11px] text-gray-400">Verás el premio anotado en las notas del pedido en que el cliente lo canjee: entrégalo con ese pedido.</p>
        </div>
      </div>
      <div class="p-4 bg-orange-50 rounded-xl border border-orange-100">
        <p class="text-xs font-semibold text-orange-700 mb-2">Resumen de operaciones</p>
        <div class="grid grid-cols-2 gap-2 text-xs text-orange-600">
          <template v-if="showTimes">
            <span>Prep promedio: <strong>{{ form.avgPrepTime }} min</strong></span>
            <span>Entrega promedio: <strong>{{ form.avgDeliveryTime }} min</strong></span>
          </template>
          <span>Zonas: <strong>{{ form.deliveryZones.filter(z => z.name.trim()).length }}</strong></span>
          <span>Retiro en el local: <strong>{{ form.pickupEnabled ? 'sí' : 'no' }}</strong></span>
        </div>
      </div>
      <button :disabled="saving" class="btn-save btn-orange" @click="save">
        <span v-if="saving" class="flex items-center justify-center gap-2">
          <svg class="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
          </svg>
          Guardando...
        </span>
        <span v-else>{{ showTimes ? 'Guardar Configuración de Operaciones' : 'Guardar envío y retiro' }}</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { ClockIcon } from '@heroicons/vue/24/outline'
import type { CommerceSettings } from '~/composables/commerce/useSettings'

const props = withDefaults(defineProps<{
  settings: CommerceSettings | null
  saving: boolean
  // Tiempos de preparación/entrega: solo tienen sentido en comida.
  showTimes?: boolean
}>(), { showTimes: true })

const emit = defineEmits<{
  save: [form: {
    avgPrepTime: number
    avgDeliveryTime: number
    freeDeliveryMinimum: number
    deliveryZones: { name: string; fee: number }[]
    pickupEnabled: boolean
    platformDelivery: boolean
    loyaltyEnabled: boolean
    loyaltyStampsRequired: number
    loyaltyReward: string
  }]
}>()

const form = ref({
  avgPrepTime: 20,
  avgDeliveryTime: 30,
  freeDeliveryMinimum: 0,
  deliveryZones: [] as { name: string; fee: number }[],
  pickupEnabled: true,
  platformDelivery: false,
  loyaltyEnabled: false,
  loyaltyStampsRequired: 10,
  loyaltyReward: '',
})

watch(() => props.settings, (s) => {
  if (!s) return
  form.value = {
    avgPrepTime: s.avgPrepTime,
    avgDeliveryTime: s.avgDeliveryTime,
    freeDeliveryMinimum: Number(s.freeDeliveryMinimum ?? 0),
    deliveryZones: (s.deliveryZones ?? []).map(z => ({ ...z })),
    pickupEnabled: s.pickupEnabled ?? true,
    platformDelivery: s.platformDelivery ?? false,
    loyaltyEnabled: s.loyaltyEnabled ?? false,
    loyaltyStampsRequired: s.loyaltyStampsRequired ?? 10,
    loyaltyReward: s.loyaltyReward ?? '',
  }
}, { immediate: true })

function addZone() {
  form.value.deliveryZones.push({ name: '', fee: 0 })
}

function save() {
  emit('save', {
    ...form.value,
    loyaltyStampsRequired: Math.min(30, Math.max(3, Math.round(Number(form.value.loyaltyStampsRequired) || 10))),
    loyaltyReward: form.value.loyaltyReward.trim(),
    deliveryZones: form.value.deliveryZones
      .filter(z => z.name.trim())
      .map(z => ({ name: z.name.trim(), fee: Number(z.fee) || 0 })),
  })
}
</script>

<style scoped>
.input-field {
  @apply w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-red-500 focus:border-red-500 transition-all duration-300 bg-white;
}
.btn-save {
  @apply w-full px-6 py-3 text-white font-semibold rounded-xl shadow-lg hover:shadow-xl transition-all duration-300 transform hover:scale-105 disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:scale-100;
}
.btn-orange { @apply bg-gradient-to-r from-orange-500 to-orange-600; }
</style>
