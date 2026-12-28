<template>
  <section v-if="stores.length" class="mb-5" aria-labelledby="nearby-stores-title">
    <div class="mb-2 flex items-baseline justify-between gap-3">
      <h2 id="nearby-stores-title" class="text-sm font-black text-gray-900">
        {{ located ? 'Tiendas cerca de ti' : 'Tiendas para ti' }}
      </h2>
      <NuxtLink
        v-if="!located && isAuthenticated"
        to="/settings"
        class="text-xs font-semibold text-workplace-red hover:underline"
      >Guarda tu ubicación para ver la distancia</NuxtLink>
    </div>

    <ul class="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0 scrollbar-none">
      <li
        v-for="s in stores"
        :key="s.id"
        class="w-64 flex-shrink-0 snap-start rounded-2xl border bg-white shadow-sm transition-shadow hover:shadow-md"
        :class="activeCommerceId === s.id ? 'border-red-400 ring-2 ring-red-100' : 'border-gray-100'"
      >
        <button type="button" class="flex w-full gap-3 p-3 text-left" :aria-pressed="activeCommerceId === s.id" @click="$emit('select', s.id)">
          <span class="flex h-12 w-12 flex-shrink-0 items-center justify-center overflow-hidden rounded-xl bg-orange-50 text-base font-black text-orange-600">
            <img v-if="s.storeLogo" :src="assetSrc(s.storeLogo)" :alt="s.name" class="h-full w-full object-cover" loading="lazy" />
            <span v-else>{{ s.name.charAt(0).toUpperCase() }}</span>
          </span>
          <span class="min-w-0 flex-1">
            <span class="flex items-center gap-1.5">
              <span class="truncate text-sm font-bold text-gray-900">{{ s.name }}</span>
              <span v-if="s.openNow === true" class="flex-shrink-0 rounded-full bg-green-100 px-1.5 py-0.5 text-[10px] font-semibold text-green-700">Abierto</span>
              <span v-else-if="s.openNow === false" class="flex-shrink-0 rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-500">Cerrado</span>
            </span>
            <span class="block truncate text-xs text-gray-500">
              {{ [s.type, distanceLabel(s.distanceMeters)].filter(Boolean).join(' · ') }}
            </span>
            <span v-if="deliveryLine(s.delivery, money)" class="mt-1 block text-xs font-medium leading-snug text-gray-700">
              {{ deliveryLine(s.delivery, money) }}<template v-if="etaLabel(s.delivery)"> · {{ etaLabel(s.delivery) }}</template>
            </span>
            <span class="mt-0.5 block text-[11px] text-gray-400">
              <template v-if="s.avgRating">★ {{ s.avgRating.toFixed(1) }} ({{ s.reviewsCount }}) · </template>{{ s.productCount }} {{ s.productCount === 1 ? 'producto' : 'productos' }}
            </span>
          </span>
        </button>
        <NuxtLink
          v-if="s.slug"
          :to="`/loja/${s.slug}`"
          class="block border-t border-gray-100 px-3 py-1.5 text-center text-xs font-semibold text-workplace-red hover:bg-red-50"
        >Ver tienda</NuxtLink>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import { useAuth } from '~/composables/auth/useAuth'
import { deliveryLine, etaLabel } from '~/utils/foodNetwork'
import { distanceLabel, type NearbyStore } from '~/utils/nearbyStores'

defineProps<{
  stores: NearbyStore[]
  located: boolean
  activeCommerceId?: string | null
}>()

defineEmits<{ select: [commerceId: string] }>()

const { isAuthenticated } = useAuth()
const { getAssetUrl } = useAssetUrl()
const assetSrc = (p: string) => getAssetUrl(p, { width: 160 }) ?? ''
const money = (n: number) => `$${n.toFixed(2)}`
</script>

<style scoped>
.scrollbar-none::-webkit-scrollbar { display: none; }
.scrollbar-none { -ms-overflow-style: none; scrollbar-width: none; }
</style>
