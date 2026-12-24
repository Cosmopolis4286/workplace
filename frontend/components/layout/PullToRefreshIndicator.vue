<template>
  <div
    v-if="isPulling || isRefreshing"
    class="pointer-events-none fixed left-1/2 z-30 -translate-x-1/2 lg:hidden"
    style="top: calc(4rem + env(safe-area-inset-top))"
    role="status"
    aria-live="polite"
    data-testid="ptr-indicator"
  >
    <div
      class="flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-lg ring-1 ring-black/5"
      :style="{ transform: `translateY(${isRefreshing ? 12 : Math.min(pullDistance, MAX_PULL) - 28}px)`, opacity: isRefreshing ? 1 : Math.min(1, pullDistance / 40) }"
    >
      <ArrowPathIcon
        class="h-5 w-5 text-workplace-red"
        :class="{ 'animate-spin': isRefreshing }"
        :style="isRefreshing ? undefined : { transform: `rotate(${Math.min(pullDistance / TRIGGER_DISTANCE, 1) * 180}deg)` }"
      />
      <span class="sr-only">{{ isRefreshing ? 'Actualizando' : pullDistance >= TRIGGER_DISTANCE ? 'Suelta para actualizar' : 'Tira para actualizar' }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ArrowPathIcon } from '@heroicons/vue/24/outline'
import { MAX_PULL, TRIGGER_DISTANCE } from '~/utils/pullToRefresh'

// Indicador del gesto «tirar para refrescar» (lo maneja el layout).
defineProps<{ isPulling: boolean; isRefreshing: boolean; pullDistance: number }>()
</script>
