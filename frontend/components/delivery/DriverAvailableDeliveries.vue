<template>
  <div v-if="items.length" class="card p-4 mb-4 border-l-4 border-l-blue-400">
    <p class="text-sm font-semibold text-gray-800 mb-1">🛵 Entregas por tomar</p>
    <p class="text-xs text-gray-500 mb-3">Nadie las ha tomado todavía. La primera persona que la toma se la queda.</p>
    <ul class="space-y-2">
      <li v-for="d in items" :key="d.id" class="flex items-center justify-between gap-3 rounded-lg bg-gray-50 px-3 py-2">
        <div class="min-w-0">
          <p class="text-sm font-medium text-gray-900 truncate">#{{ d.orderNumber }} · {{ d.commerceName }}</p>
          <p class="text-xs text-gray-500 truncate">📍 {{ d.deliveryAddress }}</p>
          <p class="text-xs text-gray-400">
            {{ deliveryWaitingLabel(d.createdAt) }}<template v-if="Number(d.deliveryFee) > 0"> · envío ${{ Number(d.deliveryFee).toFixed(2) }}</template><template v-if="d.estimatedTime"> · ~{{ d.estimatedTime }} min</template>
          </p>
        </div>
        <button
          class="flex-shrink-0 rounded-lg bg-blue-600 text-white text-xs font-semibold px-3 py-2 disabled:opacity-50"
          :disabled="!!claiming"
          @click="claim(d)"
        >{{ claiming === d.id ? 'Tomando…' : 'Tomar' }}</button>
      </li>
    </ul>
    <p v-if="error" class="mt-2 text-xs text-red-600">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { claimErrorMessage, deliveryWaitingLabel, type AvailableDelivery } from '~/utils/driverAvailable'

const emit = defineEmits<{ claimed: [] }>()

const items = ref<AvailableDelivery[]>([])
const claiming = ref<string | null>(null)
const error = ref<string | null>(null)

async function load() {
  try {
    const res = await useApi().get<{ data: AvailableDelivery[] }>('/delivery/driver/available')
    items.value = res.data
  } catch {
    // Sin perfil de repartidor activo (o sin KYC) no hay nada que tomar: no se muestra el bloque.
    items.value = []
  }
}

async function claim(d: AvailableDelivery) {
  if (claiming.value) return
  claiming.value = d.id
  error.value = null
  try {
    await useApi().post(`/delivery/driver/${d.id}/claim`, {})
    emit('claimed')
  } catch (e) {
    error.value = claimErrorMessage(e)
  } finally {
    claiming.value = null
    await load()
  }
}

onMounted(load)
</script>
