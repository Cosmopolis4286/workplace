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

    <!-- Solo el dueño: cuántas reseñas esperan su respuesta -->
    <p
      v-if="isOwner && unansweredCount > 0"
      class="mb-3 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-800"
    >
      Tienes <strong>{{ unansweredCount }}</strong> {{ unansweredCount === 1 ? 'reseña sin responder' : 'reseñas sin responder' }}.
      Responder a tus clientes da confianza a quien aún no te ha comprado.
    </p>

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
              <p class="mt-0.5 whitespace-pre-line text-sm text-gray-600">{{ review.response }}</p>
              <div v-if="isOwner && replyingId !== review.id" class="mt-1 flex gap-3 text-xs">
                <button type="button" class="font-semibold text-gray-500 hover:text-gray-800" @click="openReply(review)">Editar</button>
                <button type="button" class="text-gray-400 hover:text-red-500" @click="removeReply(review)">Eliminar respuesta</button>
              </div>
            </div>
            <button
              v-else-if="isOwner && replyingId !== review.id"
              type="button"
              class="mt-2 text-xs font-semibold text-workplace-red hover:underline"
              @click="openReply(review)"
            >
              Responder
            </button>

            <!-- Respuesta del dueño (pública) -->
            <form v-if="isOwner && replyingId === review.id" class="mt-3" @submit.prevent="submitReply(review)">
              <label :for="`reply-${review.id}`" class="sr-only">Tu respuesta pública</label>
              <textarea
                :id="`reply-${review.id}`"
                v-model="replyDraft"
                rows="3"
                maxlength="1000"
                placeholder="Agradece, aclara o ayuda. Tu respuesta es pública."
                class="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-200"
              />
              <div class="mt-1.5 flex items-center justify-between gap-2">
                <span class="text-xs text-gray-400">{{ replyDraft.length }}/1000</span>
                <div class="flex gap-2">
                  <button type="button" class="px-2 text-xs text-gray-500 hover:text-gray-800" @click="replyingId = null">Cancelar</button>
                  <button
                    type="submit"
                    class="rounded-lg bg-workplace-red px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                    :disabled="savingReply || !replyDraft.trim()"
                  >
                    {{ savingReply ? 'Enviando…' : 'Publicar respuesta' }}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { StarIcon } from '@heroicons/vue/24/solid'
import ProfileReviewSummary from '~/components/profile/ProfileReviewSummary.vue'
import { useApi } from '~/composables/core/useApi'
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import { useDateFormat } from '~/composables/core/useDateFormat'
import { useConfirm } from '~/composables/ui/useConfirm'
import { useToast } from '~/composables/ui/useToast'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import type { ProfileReview, ReviewStats } from '~/composables/users/useProfiles'

// Las reseñas son del dueño de la tienda (Review.targetId = usuario). Se
// muestran aquí, donde se decide la compra, y no solo en la pestaña del perfil.
// `isOwner`: el dueño puede responder desde aquí (la API ya lo permite en
// PATCH/DELETE /profiles/reviews/:id/response, solo para el reseñado).
const props = defineProps<{ username: string; storeName: string; isOwner?: boolean }>()

const { get, patch, del } = useApi()
const { confirm } = useConfirm()
const toast = useToast()
const { getAssetUrl } = useAssetUrl()
const { formatDate } = useDateFormat()

const reviews = ref<ProfileReview[]>([])
const stats = ref<ReviewStats>({ averageRating: null, reviewsCount: 0 })

function avatarOf(review: ProfileReview) {
  return getAssetUrl(review.author.avatar, { width: 160 }) ?? undefined
}

// ─── Respuestas del dueño ────────────────────────────────────────────────────
const replyingId = ref<string | null>(null)
const replyDraft = ref('')
const savingReply = ref(false)
const unansweredCount = computed(() => reviews.value.filter(r => !r.response).length)

function openReply(review: ProfileReview) {
  replyingId.value = review.id
  replyDraft.value = review.response ?? ''
}

async function submitReply(review: ProfileReview) {
  const text = replyDraft.value.trim()
  if (!text || savingReply.value) return
  savingReply.value = true
  try {
    const updated = await patch<ProfileReview>(`/profiles/reviews/${review.id}/response`, { response: text })
    review.response = updated.response ?? text
    review.respondedAt = updated.respondedAt ?? new Date().toISOString()
    replyingId.value = null
    toast.success('Respuesta publicada')
  } catch (err) {
    toast.error('No pudimos publicar la respuesta', getApiErrorMessage(err, 'Inténtalo de nuevo'))
  } finally {
    savingReply.value = false
  }
}

async function removeReply(review: ProfileReview) {
  const ok = await confirm({
    title: 'Eliminar respuesta',
    message: 'Tu respuesta dejará de verse en la tienda.',
    confirmText: 'Eliminar',
    variant: 'danger',
  })
  if (!ok) return
  try {
    await del(`/profiles/reviews/${review.id}/response`)
    review.response = null
    review.respondedAt = null
  } catch (err) {
    toast.error('No pudimos eliminar la respuesta', getApiErrorMessage(err, 'Inténtalo de nuevo'))
  }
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
