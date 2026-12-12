<template>
  <section v-if="stats.reviewsCount > 0" class="mt-8" aria-labelledby="store-reviews-title">
    <div class="mb-3 flex items-center justify-between gap-3">
      <h2 id="store-reviews-title" class="text-lg font-bold text-gray-900">Lo que dicen los clientes</h2>
      <NuxtLink
        v-if="stats.reviewsCount > reviews.length"
        :to="`/p/${username}?tab=reviews`"
        class="text-sm font-semibold text-workplace-red hover:underline"
      >
        Ver las {{ stats.reviewsCount }} reseñas →
      </NuxtLink>
    </div>

    <ProfileReviewSummary :stats="stats" />

    <div class="space-y-3">
      <article v-for="review in reviews" :key="review.id" class="card-premium p-5">
        <div class="flex items-start gap-3">
          <div class="h-10 w-10 flex-shrink-0 overflow-hidden rounded-full bg-gradient-to-br from-workplace-red to-red-700 flex items-center justify-center">
            <img v-if="avatarOf(review)" :src="avatarOf(review)" :alt="''" loading="lazy" decoding="async" class="h-full w-full object-cover">
            <span v-else class="text-sm font-bold text-white">{{ review.author.firstName?.[0] ?? '?' }}</span>
          </div>
          <div class="min-w-0 flex-1">
            <div class="mb-1 flex flex-wrap items-center gap-2">
              <span class="text-sm font-semibold text-gray-900">{{ review.author.firstName }} {{ review.author.lastName }}</span>
              <span class="flex gap-0.5" :aria-label="`${review.rating} de 5 estrellas`">
                <StarIcon
                  v-for="i in 5" :key="i"
                  class="h-3.5 w-3.5"
                  :class="i <= review.rating ? 'text-amber-400' : 'text-gray-200'"
                />
              </span>
              <span
                v-if="review.verifiedOrderId || review.verifiedRequestId"
                class="flex-shrink-0 rounded-full bg-green-50 px-1.5 py-0.5 text-[10px] font-semibold text-green-600"
                title="El autor completó una compra o servicio real con este negocio"
              >✓ Compra verificada</span>
              <span class="ml-auto text-xs text-gray-400">{{ formatDate(review.createdAt) }}</span>
            </div>
            <p v-if="review.comment" class="text-sm text-gray-600">{{ review.comment }}</p>
            <div v-if="review.response" class="ml-2 mt-3 border-l-2 border-gray-200 pl-3">
              <p class="text-xs font-semibold text-gray-700">Respuesta de {{ storeName }}</p>
              <p class="mt-0.5 text-sm text-gray-600">{{ review.response }}</p>
            </div>
          </div>
        </div>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { StarIcon } from '@heroicons/vue/24/solid'
import ProfileReviewSummary from '~/components/profile/ProfileReviewSummary.vue'
import { useApi } from '~/composables/core/useApi'
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import { useDateFormat } from '~/composables/core/useDateFormat'
import type { ProfileReview, ReviewStats } from '~/composables/users/useProfiles'

// Las reseñas son del dueño de la tienda (Review.targetId = usuario). Se
// muestran aquí, donde se decide la compra, y no solo en la pestaña del perfil.
const props = defineProps<{ username: string; storeName: string }>()

const { get } = useApi()
const { getAssetUrl } = useAssetUrl()
const { formatDate } = useDateFormat()

const reviews = ref<ProfileReview[]>([])
const stats = ref<ReviewStats>({ averageRating: null, reviewsCount: 0 })

function avatarOf(review: ProfileReview) {
  return getAssetUrl(review.author.avatar) ?? undefined
}

// Un cambio rápido de tienda no debe pintar las reseñas de la anterior.
let requestId = 0
async function load() {
  const myId = ++requestId
  reviews.value = []
  stats.value = { averageRating: null, reviewsCount: 0 }
  try {
    const res = await get<{
      data: ProfileReview[]
      averageRating: number | null
      reviewsCount: number
      distribution?: Record<string, number>
    }>(`/profiles/${encodeURIComponent(props.username)}/reviews?limit=5`)
    if (myId !== requestId) return
    reviews.value = res.data
    stats.value = {
      averageRating: res.averageRating,
      reviewsCount: res.reviewsCount,
      distribution: res.distribution,
    }
  } catch {
    // Sin reseñas visibles: la tienda sigue funcionando igual.
  }
}

watch(() => props.username, load, { immediate: true })
</script>
