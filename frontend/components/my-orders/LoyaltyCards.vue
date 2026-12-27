<template>
  <div v-if="cards.length" class="card p-5 border-l-4 border-l-green-400">
    <div class="flex items-center gap-2 mb-3">
      <span class="text-lg" aria-hidden="true">🎟️</span>
      <p class="text-sm font-semibold text-gray-700">Mis tarjetas de sellos</p>
    </div>
    <ul class="space-y-3">
      <li v-for="c in cards" :key="c.commerceId">
        <div class="flex items-center justify-between gap-2">
          <NuxtLink v-if="c.slug" :to="`/loja/${c.slug}`" class="text-sm font-semibold text-gray-900 hover:underline truncate">{{ c.commerceName }}</NuxtLink>
          <span v-else class="text-sm font-semibold text-gray-900 truncate">{{ c.commerceName }}</span>
          <span class="text-xs text-gray-500 flex-shrink-0">{{ loyaltyProgressText(c) }}</span>
        </div>
        <div class="mt-1 h-2 rounded-full bg-gray-100 overflow-hidden" role="progressbar" :aria-valuenow="c.stamps" aria-valuemin="0" :aria-valuemax="c.required">
          <div class="h-full rounded-full" :class="c.canRedeem ? 'bg-green-500' : 'bg-red-400'" :style="{ width: loyaltyPercent(c) + '%' }" />
        </div>
        <p class="text-xs mt-1" :class="c.canRedeem ? 'text-green-700 font-semibold' : 'text-gray-500'">
          🎁 {{ c.reward }}<template v-if="c.canRedeem"> · canjéalo en tu próximo pedido</template>
        </p>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { loyaltyPercent, loyaltyProgressText, type LoyaltyCard } from '~/utils/loyalty'

const cards = ref<LoyaltyCard[]>([])

onMounted(async () => {
  try {
    const { get } = useApi()
    const res = await get<{ data: LoyaltyCard[] }>('/catalog/loyalty/mine')
    cards.value = res.data
  } catch {
    // no es crítico: sin tarjetas simplemente no se muestra el bloque
  }
})
</script>
