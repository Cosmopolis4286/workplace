<template>
  <button
    v-if="visible"
    type="button"
    class="relative p-3 text-gray-400 hover:text-workplace-red hover:bg-red-50 rounded-xl transition-all duration-300 transform hover:scale-110 active:scale-95"
    :aria-label="totalItems > 0 ? `Abrir carrito, ${totalItems} ${totalItems === 1 ? 'producto' : 'productos'}` : 'Abrir carrito'"
    title="Carrito"
    @click="openCart"
  >
    <ShoppingCartIcon class="h-6 w-6" />
    <span
      v-if="totalItems > 0"
      class="absolute -top-1 -right-1 inline-flex items-center justify-center rounded-full min-w-5 h-5 px-1 bg-gradient-to-r from-workplace-red to-red-600 shadow-lg text-white text-xs font-bold"
    >
      {{ totalItems > 99 ? '99+' : totalItems }}
    </span>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { ShoppingCartIcon } from '@heroicons/vue/24/outline'
import { useCart } from '~/composables/catalog/useCart'

// Siempre a mano en /search; en el resto de páginas solo si hay algo en el carrito.
const route = useRoute()
const { totalItems, openCart } = useCart()
const visible = computed(() => totalItems.value > 0 || route.path.startsWith('/search'))
</script>
