<template>
  <div
    class="card-premium overflow-hidden cursor-pointer hover:shadow-lg transition-all group"
    :class="layout === 'list' ? 'flex' : ''"
    @click="$emit('open', product)"
  >
    <div
      class="bg-gray-100 relative overflow-hidden flex-shrink-0"
      :class="{
        'aspect-square': layout === 'grid',
        'aspect-[4/3]': layout === 'large',
        'w-28 sm:w-36 aspect-square': layout === 'list',
      }"
    >
      <img
        v-if="product.image"
        loading="lazy"
        decoding="async"
        :src="getAssetUrl(product.image, { width: layout === 'large' ? 640 : 320 }) ?? undefined"
        :alt="product.name"
        class="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
      >
      <div v-else class="h-full w-full flex items-center justify-center">
        <svg class="w-12 h-12 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      </div>
      <span
        v-if="product.isFeatured && showFeaturedBadge"
        class="absolute left-2 top-2 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-amber-950 shadow"
      >★ Destacado</span>
      <div v-if="layout !== 'list'" class="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
        <span class="bg-white text-red-600 font-bold text-xs px-3 py-1.5 rounded-full shadow">{{ slug ? 'Ver' : 'Pedir' }}</span>
      </div>
    </div>
    <div class="p-3" :class="layout === 'list' ? 'flex-1 min-w-0' : ''">
      <NuxtLink
        v-if="slug"
        :to="`/loja/${slug}/p/${product.id}`"
        class="block font-semibold text-gray-900 text-sm hover:underline"
        :class="layout === 'large' ? 'text-base line-clamp-2' : 'line-clamp-1'"
        @click.stop
      >
        {{ product.name }}
      </NuxtLink>
      <p v-else class="font-semibold text-gray-900 text-sm line-clamp-1">{{ product.name }}</p>
      <p v-if="layout !== 'grid' && product.description" class="mt-0.5 text-xs text-gray-500 line-clamp-2">{{ product.description }}</p>
      <div class="flex items-center justify-between gap-2 mt-0.5">
        <p class="text-red-600 font-black text-sm">
          {{ primaryPrice(Number(product.price), currency) }}
          <span v-if="previousPrice(product.price, product.compareAtPrice) !== null" class="ml-1 text-[11px] font-normal text-gray-400 line-through">{{ primaryPrice(Number(product.compareAtPrice), currency) }}</span>
        </p>
        <!-- Siempre visible (en táctil no hay "hover"): suma el producto al pedido -->
        <button
          class="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-workplace-red text-base font-bold leading-none text-white shadow-sm hover:bg-red-700"
          :aria-label="`Agregar ${product.name} al pedido`"
          @click.stop="$emit('add', product)"
        >
          +
        </button>
      </div>
      <span v-if="discountPercent(product.price, product.compareAtPrice)" class="mt-0.5 inline-block rounded bg-green-100 px-1.5 py-0.5 text-[10px] font-bold text-green-700">-{{ discountPercent(product.price, product.compareAtPrice) }}%</span>
      <p v-if="secondaryPrice(Number(product.price), currency)" class="text-[11px] text-gray-500">
        {{ secondaryPrice(Number(product.price), currency) }}
      </p>
      <p v-if="product.category?.name && !hideCategory" class="text-xs text-gray-400 mt-0.5">{{ product.category.name }}</p>
      <button
        v-if="canReport"
        class="text-[11px] text-gray-400 hover:text-red-600 hover:underline mt-1"
        @click.stop="$emit('report', product)"
      >
        Reportar
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import { useDualPrice } from '~/composables/catalog/useDualPrice'
import { discountPercent, previousPrice } from '~/utils/promo'

// Tarjeta de producto de la tienda pública, en los tres estilos que elige el
// dueño: cuadrícula, lista o tarjetas grandes.
withDefaults(defineProps<{
  product: any
  layout?: 'grid' | 'list' | 'large'
  slug?: string | null
  currency?: string | null
  canReport?: boolean
  hideCategory?: boolean
  showFeaturedBadge?: boolean
}>(), { layout: 'grid', slug: null, currency: 'USD', canReport: false, hideCategory: false, showFeaturedBadge: false })

defineEmits<{ open: [product: any]; add: [product: any]; report: [product: any] }>()

const { getAssetUrl } = useAssetUrl()
const { primary: primaryPrice, secondary: secondaryPrice } = useDualPrice()
</script>
