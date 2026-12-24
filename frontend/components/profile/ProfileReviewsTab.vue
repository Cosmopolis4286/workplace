<template>
  <div>

    <ProfileReviewSummary :stats="reviewStats" />

    <!-- Escribir / editar reseña -->
    <div v-if="currentUser && currentUser.id !== profile?.id" id="review-form-section" class="card-premium p-5 mb-6">
      <template v-if="!showReviewForm">
        <div v-if="profile?.canReview" class="flex items-center justify-between gap-3 flex-wrap">
          <p class="text-sm text-gray-600">
            {{ profile.hasReviewed ? 'Ya dejaste una reseña. Puedes editarla.' : 'Completaste una compra o servicio aquí. Ya puedes dejar tu reseña.' }}
          </p>
          <button
            class="text-sm font-semibold bg-workplace-red text-white px-4 py-2 rounded-lg hover:bg-red-700 transition-colors flex-shrink-0"
            @click="openReviewForm"
          >
            {{ profile.hasReviewed ? 'Editar mi reseña' : 'Escribir reseña' }}
          </button>
        </div>
        <div v-else class="flex items-center gap-2 text-sm text-gray-400">
          <InformationCircleIcon class="h-4 w-4 flex-shrink-0" />
          Solo puedes reseñar a este perfil si completaste una compra o servicio real con él.
        </div>
      </template>

      <template v-else>
        <p class="text-sm font-bold text-gray-900 mb-3">{{ profile?.hasReviewed ? 'Editar tu reseña' : 'Tu reseña' }}</p>
        <div class="flex gap-1 mb-3">
          <button
            v-for="i in 5" :key="i"
            type="button"
            class="p-0.5"
            @click="reviewForm.rating = i"
          >
            <StarIcon class="h-7 w-7" :class="i <= reviewForm.rating ? 'text-amber-400' : 'text-gray-200'" />
          </button>
        </div>
        <textarea
          v-model="reviewForm.comment"
          rows="3"
          maxlength="1000"
          placeholder="Cuenta tu experiencia (opcional)…"
          class="w-full text-sm border border-gray-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-red-200 resize-none"
        />
        <div class="flex flex-wrap items-center gap-2 mt-3">
          <div v-for="(photo, i) in reviewForm.photos" :key="photo" class="relative h-16 w-16">
            <img loading="lazy" decoding="async" :src="photoSrc(photo, 160)" alt="Foto de tu reseña" class="h-16 w-16 rounded-lg object-cover border border-gray-200">
            <button
              type="button"
              class="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-gray-900 text-white text-xs leading-5 text-center"
              aria-label="Quitar foto"
              @click="removePhoto(i)"
            >
              ×
            </button>
          </div>
          <label
            v-if="reviewForm.photos.length < MAX_PHOTOS"
            class="h-16 px-3 rounded-lg border border-dashed border-gray-300 text-xs text-gray-500 flex items-center justify-center cursor-pointer hover:bg-gray-50 text-center"
          >
            {{ uploadingPhoto ? 'Subiendo…' : 'Añadir foto del trabajo' }}
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple class="hidden" :disabled="uploadingPhoto" @change="handlePhotoPick">
          </label>
        </div>
        <p v-if="reviewError" class="text-xs text-red-600 mt-2">{{ reviewError }}</p>
        <div class="flex gap-3 mt-3">
          <button
            class="flex-1 border border-gray-200 text-gray-700 font-semibold py-2 rounded-xl hover:bg-gray-50 text-sm"
            @click="showReviewForm = false"
          >
            Cancelar
          </button>
          <button
            :disabled="savingReview || uploadingPhoto || reviewForm.rating === 0"
            class="flex-1 bg-workplace-red text-white font-semibold py-2 rounded-xl hover:bg-red-700 disabled:opacity-60 text-sm"
            @click="handleSubmitReview"
          >
            {{ savingReview ? 'Guardando…' : 'Publicar reseña' }}
          </button>
        </div>
      </template>
    </div>

    <!-- Reviews list -->
    <div v-if="loading" class="space-y-3">
      <div v-for="i in 3" :key="i" class="card-premium p-4 animate-pulse">
        <div class="flex gap-3">
          <div class="h-10 w-10 rounded-full bg-gray-200 flex-shrink-0" />
          <div class="flex-1 space-y-2">
            <div class="h-4 bg-gray-200 rounded w-32" />
            <div class="h-3 bg-gray-200 rounded w-full" />
          </div>
        </div>
      </div>
    </div>

    <div v-else-if="reviews.length === 0" class="text-center py-12 text-gray-400">
      <div class="text-4xl mb-2">⭐</div>
      <p class="font-medium">Sin reseñas todavía</p>
      <p v-if="profile?.canReview && !profile.hasReviewed" class="mt-1 text-sm">Cuéntale a otros cómo fue tu experiencia.</p>
      <button
        v-if="profile?.canReview && !profile.hasReviewed"
        class="mt-3 rounded-xl bg-workplace-red px-4 py-2 text-sm font-semibold text-white"
        @click="openReviewForm"
      >Sé el primero en reseñar</button>
      <p v-else-if="!isOwnProfile" class="mt-1 text-sm">Las reseñas las dejan quienes ya contrataron o compraron.</p>
    </div>

    <div v-else class="space-y-4">
      <div v-for="review in reviews" :key="review.id" class="card-premium p-5">
        <div class="flex items-start gap-3">
          <div class="h-10 w-10 rounded-full overflow-hidden flex-shrink-0 bg-gradient-to-br from-workplace-red to-red-700 flex items-center justify-center">
            <img loading="lazy" decoding="async" v-if="review.author.avatar" :src="avatarSrc(review.author.avatar)" class="h-full w-full object-cover">
            <span v-else class="text-white text-sm font-bold">{{ review.author.firstName[0] }}</span>
          </div>
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2 mb-1">
              <NuxtLink
                v-if="review.author.username"
                :to="`/p/${review.author.username}`"
                class="font-semibold text-gray-900 hover:text-workplace-red transition-colors text-sm"
              >
                {{ review.author.firstName }} {{ review.author.lastName }}
              </NuxtLink>
              <span v-else class="font-semibold text-gray-900 text-sm">{{ review.author.firstName }} {{ review.author.lastName }}</span>
              <div class="flex gap-0.5">
                <span v-for="i in 5" :key="i" class="relative h-3.5 w-3.5 inline-block">
                  <StarIcon class="h-3.5 w-3.5 text-gray-200 absolute inset-0" />
                  <span class="absolute inset-0 overflow-hidden" :style="{ width: starFill(i, review.rating) + '%' }">
                    <StarIcon class="h-3.5 w-3.5 text-amber-400" />
                  </span>
                </span>
              </div>
              <span
                v-if="review.verifiedOrderId || review.verifiedRequestId"
                class="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-green-50 text-green-600 flex-shrink-0"
                title="El autor completó una compra o servicio real con este perfil"
              >
                ✓ Compra verificada
              </span>
              <span class="text-xs text-gray-400 ml-auto">{{ formatDateTime(review.createdAt) }}</span>
            </div>
            <p v-if="review.comment" class="text-sm text-gray-600">{{ review.comment }}</p>
            <div v-if="review.photos?.length" class="flex flex-wrap gap-2 mt-2">
              <a v-for="photo in review.photos" :key="photo" :href="getAssetUrl(photo, { original: true }) ?? photo" target="_blank" rel="noopener">
                <img loading="lazy" decoding="async" :src="photoSrc(photo)" alt="Foto de la reseña" class="h-20 w-20 rounded-lg object-cover border border-gray-200">
              </a>
            </div>

            <!-- Respuesta del negocio/freelancer reseñado -->
            <div v-if="review.response" class="mt-3 ml-2 pl-3 border-l-2 border-gray-200">
              <p class="text-xs font-semibold text-gray-700">Respuesta de {{ profile?.firstName }}</p>
              <p class="text-sm text-gray-600 mt-0.5">{{ review.response }}</p>
              <button
                v-if="currentUser?.id === profile?.id"
                class="text-xs text-gray-400 hover:text-red-500 mt-1"
                @click="handleDeleteResponse(review.id)"
              >
                Eliminar respuesta
              </button>
            </div>
            <button
              v-else-if="currentUser?.id === profile?.id"
              class="text-xs font-semibold text-workplace-red hover:underline mt-2"
              @click="openResponseForm(review)"
            >
              Responder
            </button>

            <!-- Form de respuesta inline -->
            <div v-if="respondingReviewId === review.id" class="mt-2 flex gap-2">
              <input
                v-model="responseDraft"
                type="text"
                maxlength="1000"
                placeholder="Escribe una respuesta pública…"
                class="flex-1 text-sm border border-gray-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-red-200"
                @keyup.enter="handleSubmitResponse"
              />
              <button
                :disabled="savingResponse || !responseDraft.trim()"
                class="text-xs font-semibold bg-workplace-red text-white px-3 py-1.5 rounded-lg disabled:opacity-50"
                @click="handleSubmitResponse"
              >
                Enviar
              </button>
              <button class="text-xs text-gray-400 px-2" @click="respondingReviewId = null">Cancelar</button>
            </div>

            <!-- Form de reporte inline -->
            <div v-if="reportingReviewId === review.id" class="mt-2 flex gap-2">
              <input
                v-model="reportReason"
                type="text"
                maxlength="500"
                placeholder="¿Por qué reportas esta reseña? (mín. 5 caracteres)"
                class="flex-1 text-sm border border-gray-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-red-200"
                @keyup.enter="handleSubmitReport"
              />
              <button
                :disabled="sendingReport || reportReason.trim().length < 5"
                class="text-xs font-semibold bg-gray-800 text-white px-3 py-1.5 rounded-lg disabled:opacity-50"
                @click="handleSubmitReport"
              >
                Reportar
              </button>
              <button class="text-xs text-gray-400 px-2" @click="reportingReviewId = null">Cancelar</button>
            </div>
          </div>
          <div class="flex flex-col items-end gap-1 flex-shrink-0">
            <button
              v-if="currentUser?.id === review.author.id"
              class="text-gray-300 hover:text-red-500 transition-colors"
              title="Eliminar mi reseña"
              @click="handleDeleteReview(review.id)"
            >
              <XMarkIcon class="h-4 w-4" />
            </button>
            <button
              v-else-if="currentUser && currentUser.id !== profile?.id"
              class="text-gray-300 hover:text-amber-500 transition-colors text-xs"
              title="Reportar reseña"
              @click="openReportForm(review.id)"
            >
              ⚑
            </button>
          </div>
        </div>
      </div>
      <button
        v-if="hasMore"
        class="w-full rounded-xl border border-gray-200 bg-white py-3 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
        :disabled="loading"
        @click="loadMore"
      >
        {{ loading ? 'Cargando...' : 'Ver más reseñas' }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { StarIcon, XMarkIcon, InformationCircleIcon } from '@heroicons/vue/24/outline'
import type { ProfileReview } from '~/composables/users/useProfiles'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import ProfileReviewSummary from '~/components/profile/ProfileReviewSummary.vue'

// Pestaña "Reseñas" del perfil público: resumen, formulario de reseña, lista
// paginada, respuesta del reseñado y reporte de abuso. Los datos y las
// operaciones con la API los pone el perfil (cada useProfiles() tiene su
// propio estado, así que la lista vive en el padre); aquí solo vive lo de la
// interfaz: formularios abiertos, borradores y estados de "guardando".
const props = defineProps<{
  profile: { id: string; firstName?: string; canReview?: boolean; hasReviewed?: boolean } | null
  currentUser: { id: string } | null | undefined
  isOwnProfile: boolean
  reviews: ProfileReview[]
  reviewStats: { averageRating: number | null; reviewsCount: number }
  loading: boolean
  hasMore: boolean
  submit: (rating: number, comment: string, photos: string[]) => Promise<void>
  uploadPhoto: (file: File) => Promise<string>
  remove: (reviewId: string) => Promise<void>
  respond: (reviewId: string, text: string) => Promise<void>
  removeResponse: (reviewId: string) => Promise<void>
  report: (reviewId: string, reason: string) => Promise<void>
  loadMore: () => Promise<void>
}>()

const { getAssetUrl } = useAssetUrl()

function avatarSrc(av: string) {
  return getAssetUrl(av, { width: 160 }) ?? ''
}
function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat('es', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}
// Devuelve el % de relleno (0–100) de la i-ésima estrella para una puntuación decimal
function starFill(i: number, rating: number): number {
  const fill = Math.min(Math.max(rating - (i - 1), 0), 1)
  return Math.round(fill * 100)
}

// ─── Escribir / editar mi reseña ──────────────────────────────────────────────
const showReviewForm = ref(false)
const MAX_PHOTOS = 3
const reviewForm = ref<{ rating: number; comment: string; photos: string[] }>({ rating: 0, comment: '', photos: [] })
const uploadingPhoto = ref(false)
const savingReview = ref(false)
const reviewError = ref('')

function openReviewForm() {
  const own = props.reviews.find(r => r.author.id === props.currentUser?.id)
  reviewForm.value = own
    ? { rating: own.rating, comment: own.comment ?? '', photos: [...(own.photos ?? [])] }
    : { rating: 0, comment: '', photos: [] }
  reviewError.value = ''
  showReviewForm.value = true
}

async function handleSubmitReview() {
  if (!props.profile || reviewForm.value.rating === 0) return
  savingReview.value = true
  try {
    await props.submit(reviewForm.value.rating, reviewForm.value.comment, reviewForm.value.photos)
    showReviewForm.value = false
    reviewForm.value = { rating: 0, comment: '', photos: [] }
  } catch (e: unknown) {
    reviewError.value = getApiErrorMessage(e, 'No se pudo enviar la reseña')
  } finally {
    savingReview.value = false
  }
}

async function handlePhotoPick(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? []).slice(0, MAX_PHOTOS - reviewForm.value.photos.length)
  input.value = ''
  if (!files.length) return
  uploadingPhoto.value = true
  reviewError.value = ''
  try {
    for (const file of files) {
      reviewForm.value.photos.push(await props.uploadPhoto(file))
    }
  } catch (e: unknown) {
    reviewError.value = getApiErrorMessage(e, 'No se pudo subir la foto')
  } finally {
    uploadingPhoto.value = false
  }
}
function removePhoto(index: number) { reviewForm.value.photos.splice(index, 1) }
function photoSrc(url: string, width: 160 | 320 = 320) { return getAssetUrl(url, { width }) ?? '' }

function handleDeleteReview(id: string) { return props.remove(id) }
function handleDeleteResponse(id: string) { return props.removeResponse(id) }

// ─── Respuesta del negocio/freelancer a una reseña recibida ───────────────────
const respondingReviewId = ref<string | null>(null)
const responseDraft = ref('')
const savingResponse = ref(false)

function openResponseForm(review: { id: string; response?: string | null }) {
  respondingReviewId.value = review.id
  responseDraft.value = review.response ?? ''
}

async function handleSubmitResponse() {
  if (!respondingReviewId.value || !responseDraft.value.trim()) return
  savingResponse.value = true
  try {
    await props.respond(respondingReviewId.value, responseDraft.value.trim())
    respondingReviewId.value = null
    responseDraft.value = ''
  } finally {
    savingResponse.value = false
  }
}

// ─── Reportar una reseña ajena por abuso ──────────────────────────────────────
const reportingReviewId = ref<string | null>(null)
const reportReason = ref('')
const sendingReport = ref(false)

function openReportForm(reviewId: string) {
  reportingReviewId.value = reviewId
  reportReason.value = ''
}

async function handleSubmitReport() {
  if (!reportingReviewId.value || reportReason.value.trim().length < 5) return
  sendingReport.value = true
  try {
    await props.report(reportingReviewId.value, reportReason.value.trim())
    reportingReviewId.value = null
  } finally {
    sendingReport.value = false
  }
}

// El perfil abre el formulario al llegar desde el aviso "deja tu reseña".
defineExpose({ openReviewForm })
</script>
