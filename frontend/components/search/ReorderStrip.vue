<template>
  <section v-if="suggestions.length" class="mb-5" aria-labelledby="reorder-title">
    <h2 id="reorder-title" class="mb-2 text-sm font-black text-gray-900">Volver a pedir</h2>
    <ul class="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0 scrollbar-none">
      <li
        v-for="s in suggestions"
        :key="s.orderId"
        class="w-64 flex-shrink-0 snap-start rounded-2xl border border-gray-100 bg-white p-3 shadow-sm"
      >
        <div class="flex gap-3">
          <span class="flex h-11 w-11 flex-shrink-0 items-center justify-center overflow-hidden rounded-xl bg-orange-50 text-base font-black text-orange-600">
            <img v-if="s.storeLogo" :src="assetSrc(s.storeLogo)" :alt="s.commerceName" class="h-full w-full object-cover" loading="lazy" />
            <span v-else>{{ s.commerceName.charAt(0).toUpperCase() }}</span>
          </span>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5">
              <component :is="s.slug ? NuxtLink : 'span'" v-bind="s.slug ? { to: `/loja/${s.slug}` } : {}" class="truncate text-sm font-bold text-gray-900 hover:underline">{{ s.commerceName }}</component>
              <span v-if="s.openNow === true" class="flex-shrink-0 rounded-full bg-green-100 px-1.5 py-0.5 text-[10px] font-semibold text-green-700">Abierto</span>
              <span v-else-if="s.openNow === false" class="flex-shrink-0 rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-500">Cerrado</span>
            </div>
            <p class="truncate text-xs text-gray-500" :title="itemsLine(s)">{{ itemsLine(s) }}</p>
            <p class="text-[11px] text-gray-400">
              <span v-if="s.favorite" class="mr-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700" title="Ya le has pedido varias veces">♥ De siempre</span>Último pedido {{ ageLabel(s.lastOrderedAt) }}<template v-if="s.ordersCount > 1"> · {{ s.ordersCount }} pedidos</template>
            </p>
          </div>
        </div>
        <button
          type="button"
          class="mt-2 w-full rounded-xl bg-workplace-red px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
          :disabled="reorderingId !== null"
          @click="$emit('reorder', s)"
        >🔁 {{ reorderingId === s.orderId ? 'Armando…' : 'Pedir de nuevo' }}</button>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { resolveComponent } from 'vue'
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import { itemsLine, ageLabel, type ReorderSuggestion } from '~/utils/reorder'

defineProps<{
  suggestions: ReorderSuggestion[]
  reorderingId: string | null
}>()

defineEmits<{ reorder: [suggestion: ReorderSuggestion] }>()

const NuxtLink = resolveComponent('NuxtLink')
const { getAssetUrl } = useAssetUrl()
const assetSrc = (p: string) => getAssetUrl(p, { width: 160 }) ?? ''
</script>

<style scoped>
.scrollbar-none::-webkit-scrollbar { display: none; }
.scrollbar-none { -ms-overflow-style: none; scrollbar-width: none; }
</style>
