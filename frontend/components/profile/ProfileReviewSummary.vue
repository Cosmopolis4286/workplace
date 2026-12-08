<template>
  <div class="card-premium p-6 mb-6 flex flex-col sm:flex-row items-center gap-6">
    <div class="text-center">
      <div class="text-6xl font-bold text-gray-900">{{ stats.averageRating?.toFixed(1) ?? '—' }}</div>
      <!-- Estrellas con relleno parcial según puntuación exacta -->
      <div class="flex justify-center gap-0.5 mt-2">
        <span v-for="i in 5" :key="i" class="relative h-5 w-5 inline-block">
          <StarIcon class="h-5 w-5 text-gray-200 absolute inset-0" />
          <span
            class="absolute inset-0 overflow-hidden"
            :style="{ width: starFill(i, stats.averageRating ?? 0) + '%' }"
          >
            <StarIcon class="h-5 w-5 text-amber-400" />
          </span>
        </span>
      </div>
      <p class="text-xs text-gray-400 mt-1">{{ stats.reviewsCount }} reseñas</p>
    </div>

    <!-- Desglose por estrellas (sobre todas las reseñas, no solo las cargadas) -->
    <div class="flex-1 space-y-1.5 w-full">
      <div v-for="star in [5, 4, 3, 2, 1]" :key="star" class="flex items-center gap-2 text-sm">
        <span class="w-4 text-gray-500 text-right">{{ star }}</span>
        <StarIcon class="h-3.5 w-3.5 text-amber-400 flex-shrink-0" />
        <div class="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
          <div
            class="h-full bg-amber-400 rounded-full transition-all duration-500"
            :style="{ width: starPercent(star) + '%' }"
          />
        </div>
        <span class="w-6 text-gray-400 text-xs">{{ starCount(star) }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { ReviewStats } from '~/composables/users/useProfiles'

const props = defineProps<{ stats: ReviewStats }>()

function starCount(star: number): number {
  return props.stats.distribution?.[String(star)] ?? 0
}
function starPercent(star: number): number {
  if (!props.stats.reviewsCount) return 0
  return Math.round((starCount(star) / props.stats.reviewsCount) * 100)
}
// % de relleno (0–100) de la i-ésima estrella para una puntuación decimal
function starFill(i: number, rating: number): number {
  const fill = Math.min(Math.max(rating - (i - 1), 0), 1)
  return Math.round(fill * 100)
}
</script>
