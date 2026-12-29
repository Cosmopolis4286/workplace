<template>
  <NuxtLayout :name="layout">
    <div class="max-w-2xl mx-auto px-4 py-6">
      <NuxtLink to="/nexo" class="text-sm text-gray-500 hover:text-gray-800">← Volver a Nexo</NuxtLink>

      <div v-if="loading" class="mt-4 h-40 rounded-2xl bg-gray-100 animate-pulse" aria-busy="true" />
      <p v-else-if="missing" class="mt-4 rounded-2xl bg-white border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
        Esta publicación ya no está disponible.
      </p>

      <article v-else-if="post" class="mt-4">
        <p v-if="showTelegramNudge" class="mb-3 flex items-start gap-3 rounded-2xl bg-sky-50 px-4 py-3 text-sm text-sky-900" role="status">
          <span class="flex-1">
            ¿Quieres que te avisemos por Telegram cuando te respondan? Así no dependes de abrir la app.
            <NuxtLink to="/settings#telegram" class="font-semibold underline">Vincular Telegram</NuxtLink>
          </span>
          <button class="text-xs text-sky-700 hover:underline" @click="dismissTelegramNudge">Ahora no</button>
        </p>
        <div class="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <div class="flex flex-wrap items-center gap-2 text-xs text-gray-500">
            <span class="rounded-full bg-gray-100 px-2 py-0.5 font-semibold text-gray-700">{{ typeMeta(post.type).emoji }} {{ typeMeta(post.type).label }}</span>
            <span v-if="post.seeking" class="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">👀 Se busca</span>
            <span>
              <NuxtLink :to="`/nexo/vecino/${post.authorId}`" class="font-semibold underline">{{ post.authorName }}</NuxtLink>
              <span v-if="tierLabel(post.authorTier)" class="ml-1 rounded-full bg-green-50 px-1.5 py-0.5 text-[10px] font-semibold text-green-700">{{ tierLabel(post.authorTier) }}</span>
              · {{ [post.parish, post.municipality].filter(Boolean).join(', ') }} · {{ timeAgo(post.createdAt) }}
            </span>
          </div>
          <h1 class="mt-2 text-xl font-black text-gray-900">{{ post.title }}</h1>
          <p v-if="post.priceUsd != null" class="mt-1 text-lg font-bold text-gray-800">{{ priceLabel(post.priceUsd) }}</p>
          <p v-if="post.body" class="mt-2 whitespace-pre-line text-sm text-gray-700">{{ post.body }}</p>
          <ul v-if="post.photos.length" class="mt-3 flex gap-2 overflow-x-auto" aria-label="Fotos">
            <li v-for="url in post.photos" :key="url" class="flex-shrink-0">
              <a :href="fullSrc(url)" target="_blank" rel="noopener">
                <img :src="assetSrc(url)" :alt="`Foto de ${post.title}`" loading="lazy" class="h-40 w-auto max-w-[80vw] rounded-xl bg-gray-100 object-cover" />
              </a>
            </li>
          </ul>

          <p v-if="post.status === 'RESOLVED'" class="mt-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">Ya está resuelto. ¡Gracias, vecinos!</p>
          <p v-else-if="post.status === 'REVIEW'" class="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            En revisión{{ post.reviewReason ? ` (${post.reviewReason})` : '' }}: todavía no la ven los demás.
          </p>

          <div v-if="post.status === 'OPEN' && interestLabel(post.type)" class="mt-4 flex flex-wrap items-center gap-2">
            <template v-if="!post.isAuthor">
              <NuxtLink v-if="!isAuthenticated" :to="{ path: '/login', query: { redirect: `/nexo/${id}` } }" class="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">🙋 {{ interestLabel(post.type) }}</NuxtLink>
              <button
                v-else
                type="button"
                class="rounded-xl border px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60"
                :class="post.interested ? 'border-green-200 bg-green-50 text-green-800' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'"
                :aria-pressed="post.interested"
                :disabled="interestBusy"
                @click="toggleInterest"
              >{{ post.interested ? '✓ ' : '🙋 ' }}{{ interestLabel(post.type) }}</button>
            </template>
            <span v-if="post.interestCount" class="text-xs font-semibold text-gray-500">{{ interestCountLabel(post.interestCount) }}</span>
          </div>

          <ResolveThanks v-if="thanking" class="mt-4" :comments="thankable" :busy="closing" @done="resolve" @cancel="thanking = false" />
          <p v-if="post.isAuthor && post.expiresAt" class="mt-3 text-xs font-semibold text-gray-500">{{ lifecycle(post).label }}</p>
          <div class="mt-4 flex flex-wrap gap-2">
            <a v-if="post.whatsapp && !post.isAuthor" :href="contactLink(post.whatsapp, post.title)" target="_blank" rel="noopener" class="rounded-xl bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700">Escribir por WhatsApp</a>
            <a :href="shareLink" target="_blank" rel="noopener" class="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">Compartir por WhatsApp</a>
            <template v-if="post.isAuthor && post.status !== 'RESOLVED'">
              <button v-if="post.canRenew" class="rounded-xl bg-workplace-red px-4 py-2 text-sm font-semibold text-white hover:bg-red-700" @click="renew">Renovar publicación</button>
              <button class="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50" @click="startResolve">Ya está resuelto</button>
              <button class="rounded-xl px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50" @click="removePost">Borrar</button>
            </template>
            <template v-else-if="!post.isAuthor">
              <button v-if="isAuthenticated" class="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50" @click="toggleFollow">
                {{ post.following ? '✓ Siguiendo a ' + post.authorName : '＋ Seguir a ' + post.authorName }}
              </button>
              <button class="rounded-xl px-4 py-2 text-sm text-gray-500 hover:bg-gray-50" @click="reporting = !reporting">Reportar</button>
            </template>
          </div>
          <p v-if="!isAuthenticated && post.status === 'OPEN'" class="mt-3 text-xs text-gray-500">
            <NuxtLink :to="{ path: '/login', query: { redirect: route.fullPath } }" class="underline font-semibold">Entra</NuxtLink> o
            <NuxtLink to="/register" class="underline font-semibold">crea tu cuenta</NuxtLink> para responder y escribir por WhatsApp.
          </p>
          <p v-if="post.type === 'SELL'" class="mt-3 text-[11px] text-gray-400">Cuida tu dinero: encuéntrense en un lugar público y no pagues por adelantado a desconocidos.</p>

          <div v-if="reporting" class="mt-3 rounded-xl bg-gray-50 p-3" role="group" aria-label="Motivo del reporte">
            <p class="text-xs font-semibold text-gray-700 mb-2">¿Qué pasa con esta publicación?</p>
            <div class="flex flex-wrap gap-2">
              <button v-for="r in REPORT_REASONS" :key="r.value" class="rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-100" @click="sendReport({ postId: post.id, reason: r.value })">{{ r.label }}</button>
            </div>
          </div>
        </div>

        <section class="mt-5" aria-labelledby="resp">
          <h2 id="resp" class="font-bold text-gray-900 mb-2">Respuestas ({{ post.comments.length }})</h2>
          <ul v-if="post.comments.length" class="space-y-2">
            <li v-for="c in post.comments" :key="c.id" class="rounded-xl bg-white border border-gray-100 px-4 py-2.5 text-sm">
              <NuxtLink :to="`/nexo/vecino/${c.authorId}`" class="font-semibold text-gray-800 underline">{{ c.authorName }}</NuxtLink>
              <span v-if="tierLabel(c.authorTier)" class="ml-1 rounded-full bg-green-50 px-1.5 py-0.5 text-[10px] font-semibold text-green-700">{{ tierLabel(c.authorTier) }}</span>
              <span class="text-xs text-gray-400"> · {{ timeAgo(c.createdAt) }}</span>
              <span v-if="c.helpful" class="ml-1 text-xs font-semibold text-green-700">✔ Me ayudó</span>
              <p class="text-gray-700">{{ c.body }}</p>
              <div class="mt-0.5 flex gap-3">
                <button v-if="post.isAuthor && !c.mine" class="text-xs font-semibold text-green-700 hover:text-green-800" @click="markHelpful(c)">{{ c.helpful ? 'Quitar «me ayudó»' : '👍 Me ayudó' }}</button>
                <button v-if="isAuthenticated && !c.mine" class="text-[11px] text-gray-400 hover:text-gray-600" @click="sendReport({ commentId: c.id, reason: 'OTHER' })">Reportar</button>
              </div>
            </li>
          </ul>
          <p v-else class="text-sm text-gray-500">Todavía nadie ha respondido.</p>

          <form v-if="isAuthenticated && post.status === 'OPEN'" class="mt-3 flex gap-2" @submit.prevent="sendComment">
            <input v-model="comment" type="text" maxlength="200" placeholder="Ej.: Yo puedo, escríbeme" aria-label="Tu respuesta" class="min-w-0 flex-1 rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:border-workplace-red" />
            <button :disabled="sending || !comment.trim()" class="flex-shrink-0 rounded-xl bg-workplace-red px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">Responder</button>
          </form>
        </section>
        <p v-if="msg" class="mt-3 rounded-xl bg-blue-50 px-3 py-2 text-sm text-blue-800" role="status">{{ msg }}</p>
      </article>
    </div>
  </NuxtLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useApi } from '~/composables/core/useApi'
import { useAuth } from '~/composables/auth/useAuth'
import { useConfirm } from '~/composables/ui/useConfirm'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import { useNotificationPreferences } from '~/composables/notifications/useNotificationPreferences'
import ResolveThanks from '~/components/community/ResolveThanks.vue'
import { REPORT_REASONS, interestCountLabel, interestLabel, lifecycle, contactLink, postShareText, postUrl, priceLabel, tierLabel, timeAgo, typeMeta, type HelpfulTier, type PostType } from '~/utils/community'

definePageMeta({ layout: false })

interface PostDetail {
  id: string; type: PostType; title: string; body: string | null; priceUsd: number | null
  municipality: string; parish: string | null; status: string; createdAt: string; authorName: string
  isAuthor: boolean; reviewReason: string | null; whatsapp: string | null
  expiresAt?: string | null; canRenew?: boolean
  interested?: boolean; interestCount?: number; seeking?: boolean
  authorId: string; authorTier: HelpfulTier; following: boolean; photos: string[]
  comments: { id: string; body: string; createdAt: string; authorId: string; authorName: string; authorTier: HelpfulTier; helpful: boolean; mine: boolean }[]
}

const route = useRoute()
const { get, post: apiPost, put, del } = useApi()
const { isAuthenticated } = useAuth()
const { confirm } = useConfirm()
const layout = computed(() => (isAuthenticated.value ? 'default' : 'public'))
const { getAssetUrl } = useAssetUrl()
const assetSrc = (p: string) => getAssetUrl(p, { width: 640 }) ?? ''
const fullSrc = (p: string) => getAssetUrl(p) ?? ''
const id = String(route.params.id)

const post = ref<PostDetail | null>(null)

// Invita a vincular Telegram a quien espera una respuesta (autor) o ya respondió,
// solo si el servidor tiene bot y la cuenta aún no lo vinculó. Se puede descartar.
const NUDGE_KEY = 'nexo_telegram_nudge_off'
const { prefs, load: loadPrefs } = useNotificationPreferences()
const nudgeOff = ref(false)
const showTelegramNudge = computed(() => {
  const st = prefs.value?.status
  const involved = !!post.value && (post.value.isAuthor || post.value.comments.some(c => c.mine))
  return isAuthenticated.value && involved && !nudgeOff.value && !!st?.telegramAvailable && !st.telegramLinked
})
function dismissTelegramNudge() {
  nudgeOff.value = true
  if (import.meta.client) localStorage.setItem(NUDGE_KEY, '1')
}
const loading = ref(true)
const missing = ref(false)
const comment = ref('')
const sending = ref(false)
const reporting = ref(false)
const msg = ref('')

const origin = computed(() => (import.meta.client ? window.location.origin : ''))
const shareLink = computed(() =>
  post.value ? `https://wa.me/?text=${encodeURIComponent(postShareText(post.value, postUrl(origin.value, post.value.id)))}` : '#',
)

useHead(() => ({
  title: post.value ? `${post.value.title} · Nexo` : 'Nexo · WorkPlace',
  meta: [{ name: 'description', content: post.value?.body || 'Lo útil de tu zona en Nexo.' }],
}))

async function load() {
  try {
    const res = await get<{ data: PostDetail }>(`/public/community/posts/${id}`)
    post.value = res.data
  } catch {
    missing.value = true
  } finally {
    loading.value = false
  }
}

async function sendComment() {
  if (sending.value || !comment.value.trim()) return
  sending.value = true
  msg.value = ''
  try {
    const res = await apiPost<{ data: { inReview: boolean } }>(`/community/posts/${id}/comments`, { body: comment.value.trim() })
    comment.value = ''
    msg.value = res.data.inReview ? 'Tu respuesta quedó en revisión.' : ''
    await load()
  } catch (e) {
    msg.value = getApiErrorMessage(e, 'No se pudo enviar tu respuesta.')
  } finally {
    sending.value = false
  }
}

async function sendReport(body: { postId?: string; commentId?: string; reason: string }) {
  try {
    await apiPost('/community/reports', body)
    reporting.value = false
    msg.value = 'Gracias por avisar. Lo revisaremos.'
  } catch (e) {
    msg.value = getApiErrorMessage(e, isAuthenticated.value ? 'No se pudo enviar el reporte.' : 'Entra para poder reportar.')
  }
}

async function toggleFollow() {
  if (!post.value) return
  try {
    const next = !post.value.following
    if (next) await put(`/community/neighbors/${post.value.authorId}/follow`, {})
    else await del(`/community/neighbors/${post.value.authorId}/follow`)
    post.value.following = next
  } catch (e) {
    msg.value = getApiErrorMessage(e, 'No se pudo actualizar.')
  }
}

async function markHelpful(c: { id: string; helpful: boolean }) {
  try {
    await put(`/community/comments/${c.id}/helpful`, { helpful: !c.helpful })
    await load()
  } catch (e) {
    msg.value = getApiErrorMessage(e, 'No se pudo marcar.')
  }
}

async function renew() {
  try {
    await put(`/community/posts/${id}/renew`, {})
    msg.value = 'Listo: tu publicación sigue vigente.'
    await load()
  } catch (e) {
    msg.value = getApiErrorMessage(e, 'No se pudo renovar.')
  }
}

const interestBusy = ref(false)

async function toggleInterest() {
  if (!post.value || interestBusy.value) return
  interestBusy.value = true
  try {
    const res = await put<{ data: { interested: boolean; count: number } }>(`/community/posts/${id}/interest`, { on: !post.value.interested })
    post.value.interested = res.data.interested
    post.value.interestCount = res.data.count
  } catch (e) {
    msg.value = getApiErrorMessage(e, 'No se pudo sumar tu «yo también».')
  } finally {
    interestBusy.value = false
  }
}

// Si alguien respondió, antes de cerrar se ofrece agradecer a quien ayudó.
const thanking = ref(false)
const closing = ref(false)
const thankable = computed(() => (post.value?.comments ?? []).filter(c => !c.mine))

function startResolve() {
  if (thankable.value.length) thanking.value = true
  else resolve([])
}

async function resolve(thanksCommentIds: string[]) {
  closing.value = true
  try {
    const res = await put<{ data: { thanked: number } }>(`/community/posts/${id}/resolve`, { thanksCommentIds })
    thanking.value = false
    msg.value = res.data.thanked
      ? `¡Listo! Les avisamos a ${res.data.thanked} ${res.data.thanked === 1 ? 'vecino' : 'vecinos'} que les diste las gracias.`
      : ''
    await load()
  } catch (e) {
    msg.value = getApiErrorMessage(e, 'No se pudo actualizar.')
  } finally {
    closing.value = false
  }
}

async function removePost() {
  const ok = await confirm({
    title: 'Borrar publicación',
    message: 'La publicación dejará de verse para todos. ¿Quieres borrarla?',
    confirmText: 'Borrar',
    variant: 'danger',
  })
  if (!ok) return
  try {
    await del(`/community/posts/${id}`)
    await navigateTo('/nexo')
  } catch (e) {
    msg.value = getApiErrorMessage(e, 'No se pudo borrar.')
  }
}

onMounted(() => {
  nudgeOff.value = localStorage.getItem(NUDGE_KEY) === '1'
  if (isAuthenticated.value && !nudgeOff.value) loadPrefs()
  // «Ya está resuelto» desde Mis publicaciones llega con ?resolver=1: abre directo el panel de gracias.
  load().then(() => {
    if (route.query.resolver === '1' && post.value?.isAuthor && post.value.status === 'OPEN' && thankable.value.length) thanking.value = true
  })
})
</script>
