<template>
  <div
    class="group bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden
           hover:shadow-lg hover:-translate-y-0.5 hover:border-red-100
           hover:ring-2 hover:ring-red-500/10
           transition-all duration-300 cursor-pointer flex flex-col"
    :class="{ 'opacity-70': isClosed }"
    @click="$emit('view', product)"
  >
    <!-- Imagen -->
    <div class="relative aspect-[4/3] bg-gray-100 overflow-hidden flex-shrink-0">
      <img loading="lazy" decoding="async"
        v-if="product.image && !imgError"
        :src="withThumb(product.image, 640)"
        :alt="product.name"
        class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        @error="imgError = true"
      />
      <div v-else class="w-full h-full bg-gradient-to-br from-gray-100 to-gray-200 flex items-center justify-center">
        <svg class="w-10 h-10 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"
            d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/>
        </svg>
      </div>

      <!-- Publicidad: siempre rotulada, nunca disfrazada de resultado orgánico -->
      <span
        v-if="sponsored"
        class="absolute bottom-2 left-2 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white"
      >Patrocinado</span>

      <!-- Categoría (izquierda) y Nuevo / Popular (derecha, determinístico): en
           una sola fila para que un nombre largo se recorte en vez de pisar al otro -->
      <div v-if="product.category?.name || badge" class="absolute inset-x-2 top-2 flex items-start justify-between gap-1">
        <span
          v-if="product.category?.name"
          class="min-w-0 truncate text-[10px] font-bold px-2 py-0.5 rounded-full text-white shadow-sm"
          :style="{ backgroundColor: product.category?.color || '#ef4444' }"
          :title="product.category.name"
        >
          {{ product.category.name }}
        </span>
        <span
          v-if="badge"
          class="ml-auto flex-shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full text-white shadow-sm"
          :class="badge === 'Nuevo' ? 'bg-emerald-500' : 'bg-orange-500'"
        >
          {{ badge }}
        </span>
      </div>

      <!-- Botón favorito -->
      <button
        class="absolute bottom-1 left-1 w-11 h-11 sm:bottom-2 sm:left-2 sm:w-7 sm:h-7 flex items-center justify-center rounded-full bg-white/90 backdrop-blur-sm shadow-sm hover:bg-white transition-all duration-200 active:scale-90"
        :title="isFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos'"
        @click.stop="$emit('toggle-favorite', product.id)"
      >
        <svg class="w-3.5 h-3.5" :class="isFavorite ? 'text-red-500' : 'text-gray-400'" :fill="isFavorite ? 'currentColor' : 'none'" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4.318 6.318a4.5 4.5 0 016.364 0L12 7.636l1.318-1.318a4.5 4.5 0 116.364 6.364L12 21l-7.682-7.682a4.5 4.5 0 010-6.364z"/>
        </svg>
      </button>

      <!-- Tiempo preparación (bottom-right) -->
      <div v-if="product.preparationTime" class="absolute bottom-2 right-2">
        <span class="flex items-center gap-1 text-[10px] font-semibold bg-black/60 text-white backdrop-blur-sm px-2 py-0.5 rounded-full">
          <svg class="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/>
          </svg>
          {{ product.preparationTime }}min
        </span>
      </div>
    </div>

    <!-- Contenido -->
    <div class="p-3 flex flex-col flex-1">
      <!-- Nombre -->
      <h3 class="text-sm font-bold text-gray-900 line-clamp-2 leading-snug group-hover:text-red-600 transition-colors duration-200 mb-1">
        {{ product.name }}
      </h3>

      <!-- Descripción -->
      <p v-if="product.description" class="text-xs text-gray-400 line-clamp-1 mb-1.5">
        {{ product.description }}
      </p>

      <!-- Comercio -->
      <div class="flex items-center gap-1 mb-2">
        <svg class="w-3 h-3 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
            d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5"/>
        </svg>
        <NuxtLink
          v-if="storeLink"
          :to="storeLink"
          class="text-[11px] text-red-500 hover:underline font-medium truncate"
          @click.stop
        >{{ product.commerce?.name }}</NuxtLink>
        <span v-else class="text-[11px] text-gray-400 truncate">{{ product.commerce?.name }}</span>
      </div>

      <!-- Contexto de la tienda (como iFood/Uber Eats): abierto/cerrado y envío -->
      <div v-if="openStatus || deliverySummary || otherStoresLabel" class="mb-2 space-y-0.5">
        <p
          v-if="openStatus"
          class="flex items-center gap-1 text-[11px] font-semibold"
          :class="openStatus.open ? 'text-green-700' : 'text-gray-500'"
        >
          <span class="h-1.5 w-1.5 rounded-full flex-shrink-0" :class="openStatus.open ? 'bg-green-500' : 'bg-gray-400'" aria-hidden="true" />
          <span class="truncate">{{ openStatus.label }}</span>
        </p>
        <p v-if="deliverySummary" class="text-[11px] leading-snug text-gray-500 line-clamp-2">🛵 {{ deliverySummary }}</p>
        <p
          v-if="otherStoresLabel"
          class="text-[11px] font-semibold truncate"
          :class="cheaperElsewhere ? 'text-green-700' : 'text-gray-500'"
        >
          {{ otherStoresLabel }}
        </p>
      </div>

      <!-- Rating + calorías -->
      <div class="flex items-center gap-1 mb-3 min-h-[16px]">
        <div v-if="reviewsCount > 0" class="flex items-center gap-0.5">
          <template v-for="n in 5" :key="n">
            <svg class="w-3 h-3" :class="n <= Math.round(displayRating) ? 'text-amber-400' : 'text-gray-200'" viewBox="0 0 20 20" fill="currentColor">
              <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"/>
            </svg>
          </template>
        </div>
        <span v-if="reviewsCount > 0" class="text-[11px] font-semibold text-gray-600">{{ displayRating.toFixed(1) }}</span>
        <span v-if="reviewsCount > 0" class="text-[10px] text-gray-400">({{ reviewsCount }})</span>
        <span v-else class="text-[10px] text-gray-400">Sin reseñas todavía</span>
        <span v-if="product.calories" class="ml-auto flex items-center gap-0.5 text-[10px] text-gray-400">
          <svg class="w-2.5 h-2.5 text-orange-400" viewBox="0 0 24 24" fill="currentColor">
            <path d="M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67z"/>
          </svg>
          {{ product.calories }} kcal
        </span>
      </div>

      <!-- Footer: precio arriba, acciones debajo (a ancho completo: en tarjetas
           angostas el precio y los botones en una sola fila se cortaban) -->
      <div class="mt-auto pt-1">
        <div class="flex items-baseline gap-x-1 min-w-0">
          <span class="flex items-baseline gap-1.5 whitespace-nowrap">
            <span class="text-base font-black text-red-600">${{ formatPrice(product.price) }}</span>
            <span v-if="oldPrice !== null" class="text-xs text-gray-400 line-through">${{ formatPrice(oldPrice) }}</span>
            <span v-if="offPercent" class="rounded bg-green-100 px-1 text-[10px] font-bold text-green-700">-{{ offPercent }}%</span>
          </span>
          <span v-if="product.unit && product.unit !== 'unidad'" class="text-xs text-gray-400 truncate">/ {{ product.unit }}</span>
        </div>
        <div v-if="convertedPrice && defaultRate" class="text-xs text-gray-500 whitespace-nowrap">
          {{ defaultRate.symbol }} {{ convertedPrice.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }}
        </div>

        <div class="flex items-center gap-1.5 mt-2">
          <template v-if="!isOwner">
            <!-- Si ya está en carrito: controles +/- inline -->
            <div
              v-if="cartQty > 0"
              class="flex flex-1 min-w-0 items-center justify-between bg-red-600 rounded-xl overflow-hidden shadow-sm shadow-red-200"
              @click.stop
            >
              <button
                class="w-9 h-8 flex items-center justify-center text-white hover:bg-red-700 transition-colors font-bold text-base"
                aria-label="Quitar uno"
                @click.stop="handleDecrement"
              >−</button>
              <span class="text-xs font-black text-white">{{ cartQty }}</span>
              <button
                class="w-9 h-8 flex items-center justify-center text-white hover:bg-red-700 transition-colors font-bold text-base"
                aria-label="Agregar uno"
                @click.stop="handleAdd"
              >+</button>
            </div>

            <!-- Si no está en carrito: botón añadir -->
            <button
              v-else
              class="flex flex-1 min-w-0 items-center justify-center gap-1.5 h-11 sm:h-8 text-xs font-bold text-white bg-red-600 rounded-xl px-2
                     hover:bg-red-700 transition-all duration-200 active:scale-95 shadow-sm shadow-red-200"
              :class="{ 'scale-95': addedFlash }"
              @click.stop="handleAdd"
            >
              <svg class="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5"
                  d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"/>
              </svg>
              <span class="truncate">Añadir</span>
            </button>
          </template>
          <!-- Ver detalle -->
          <button
            class="flex items-center justify-center w-11 h-11 sm:w-8 sm:h-8 flex-shrink-0 text-gray-400 border border-gray-200 rounded-xl hover:bg-gray-50 hover:text-gray-600 transition-all duration-200 active:scale-95"
            :class="{ 'flex-1 w-auto gap-1.5 text-xs font-semibold': isOwner }"
            title="Ver detalle"
            aria-label="Ver detalle"
            @click.stop="$emit('view', product)"
          >
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
            </svg>
            <span v-if="isOwner">Ver</span>
          </button>
        </div>
      </div>

      <OwnerActionsBar
        v-if="isOwner"
        :is-active="product.status === 'AVAILABLE'"
        @toggle-status="$emit('toggle-status', product.id)"
        @edit="$emit('edit', product.id)"
        @delete="$emit('delete', product.id)"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { withThumb } from '~/utils/assetThumb'
import type { CatalogProduct } from '~/composables/catalog/useCatalog'
import { useExchangeRates } from '~/composables/wallets/useExchangeRates'
import { useCart } from '~/composables/catalog/useCart'
import OwnerActionsBar from '~/components/search/OwnerActionsBar.vue'
import { getOpenStatus, parseBusinessHours } from '~/utils/businessHours'
import { cardDeliveryLine, cardPrice } from '~/utils/storeDelivery'
import { isCheaperElsewhere, offersLabel } from '~/utils/storeOffers'

import { discountPercent, previousPrice } from '~/utils/promo'
const props = defineProps<{ product: CatalogProduct; isOwner?: boolean; isFavorite?: boolean; sponsored?: boolean }>()
defineEmits<{
  view: [product: CatalogProduct]
  order: [product: CatalogProduct]
  'toggle-favorite': [productId: string]
  'toggle-status': [productId: string]
  edit: [productId: string]
  delete: [productId: string]
}>()

const { addItem, increment, decrement, getQuantity } = useCart()
const addedFlash = ref(false)
const cartQty = computed(() => getQuantity(props.product.id))

function handleAdd() {
  addItem(props.product)
  addedFlash.value = true
  setTimeout(() => { addedFlash.value = false }, 300)
}

function handleDecrement() {
  decrement(props.product.id)
}

const imgError = ref(false)
const { defaultRate } = useExchangeRates()

// Solo datos reales: el rating sale de las reseñas del vendedor y los badges
// de la fecha de creación y las ventas. Antes se inventaban a partir del ID
// del producto (estrellas y "Nuevo"/"Popular" que no significaban nada).
// Tienda: enlace público, estado según su horario y resumen de envío.
const storeLink = computed(() => {
  const c = props.product.commerce
  if (c?.slug) return `/loja/${c.slug}`
  return c?.user?.username ? `/p/${c.user.username}` : null
})
const openStatus = computed(() => getOpenStatus(parseBusinessHours(props.product.commerce?.businessHours)))
const isClosed = computed(() => openStatus.value?.open === false)
const deliverySummary = computed(() =>
  cardDeliveryLine(props.product.commerce?.settings, (n: number) => `$${formatPrice(n)}`),
)

const otherStoresLabel = computed(() => offersLabel(props.product.offers, n => `$${formatPrice(n)}`))
const oldPrice = computed(() => previousPrice(props.product.price, props.product.compareAtPrice))
const offPercent = computed(() => discountPercent(props.product.price, props.product.compareAtPrice))
const cheaperElsewhere = computed(() => isCheaperElsewhere(props.product.price, props.product.offers))

const reviewsCount = computed(() => props.product.commerce?.user?.reviewsCount ?? 0)
const displayRating = computed(() => props.product.commerce?.user?.rating ?? 0)

const NEW_DAYS = 14
const POPULAR_SALES = 5
const badge = computed((): 'Nuevo' | 'Popular' | null => {
  if ((props.product.salesCount ?? 0) >= POPULAR_SALES) return 'Popular'
  if (props.product.createdAt) {
    const ageDays = (Date.now() - new Date(props.product.createdAt).getTime()) / 86_400_000
    if (ageDays >= 0 && ageDays <= NEW_DAYS) return 'Nuevo'
  }
  return null
})

// Conversión a moneda del usuario
const convertedPrice = computed(() => {
  if (!defaultRate.value) return null
  return props.product.price * defaultRate.value.rateToUsd
})

const formatPrice = cardPrice
</script>
