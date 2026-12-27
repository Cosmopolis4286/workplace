<template>
  <NuxtLayout :name="layout">
    <div class="max-w-2xl mx-auto px-4 py-6">
      <NuxtLink to="/nexo" class="text-sm text-gray-500 hover:text-gray-800">← Volver a Nexo</NuxtLink>

      <div v-if="loading" class="mt-4 h-40 rounded-2xl bg-gray-100 animate-pulse" aria-busy="true" />
      <p v-else-if="missing" class="mt-4 rounded-2xl bg-white border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
        Esta publicación ya no está disponible.
      </p>

      <article v-else-if="post" class="mt-4">
        <div class="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <div class="flex flex-wrap items-center gap-2 text-xs text-gray-500">
            <span class="rounded-full bg-gray-100 px-2 py-0.5 font-semibold text-gray-700">{{ typeMeta(post.type).emoji }} {{ typeMeta(post.type).label }}</span>
            <span>{{ post.authorName }} · {{ [post.parish, post.municipality].filter(Boolean).join(', ') }} · {{ timeAgo(post.createdAt) }}</span>
          </div>
          <h1 class="mt-2 text-xl font-black text-gray-900">{{ post.title }}</h1>
          <p v-if="post.priceUsd != null" class="mt-1 text-lg font-bold text-gray-800">{{ priceLabel(post.priceUsd) }}</p>
          <p v-if="post.body" class="mt-2 whitespace-pre-line text-sm text-gray-700">{{ post.body }}</p>

          <p v-if="post.status === 'RESOLVED'" class="mt-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">Ya está resuelto. ¡Gracias, vecinos!</p>
          <p v-else-if="post.status === 'REVIEW'" class="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            En revisión{{ post.reviewReason ? ` (${post.reviewReason})` : '' }}: todavía no la ven los demás.
          </p>

          <div class="mt-4 flex flex-wrap gap-2">
            <a v-if="post.whatsapp && !post.isAuthor" :href="contactLink(post.whatsapp, post.title)" target="_blank" rel="noopener" class="rounded-xl bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700">Escribir por WhatsApp</a>
            <a :href="shareLink" target="_blank" rel="noopener" class="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">Compartir por WhatsApp</a>
            <template v-if="post.isAuthor && post.status !== 'RESOLVED'">
              <button class="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50" @click="resolve">Ya está resuelto</button>
              <button class="rounded-xl px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50" @click="removePost">Borrar</button>
            </template>
            <button v-else-if="!post.isAuthor" class="rounded-xl px-4 py-2 text-sm text-gray-500 hover:bg-gray-50" @click="reporting = !reporting">Reportar</button>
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
              <span class="font-semibold text-gray-800">{{ c.authorName }}</span>
              <span class="text-xs text-gray-400"> · {{ timeAgo(c.createdAt) }}</span>
              <p class="text-gray-700">{{ c.body }}</p>
              <button v-if="isAuthenticated && !c.mine" class="mt-0.5 text-[11px] text-gray-400 hover:text-gray-600" @click="sendReport({ commentId: c.id, reason: 'OTHER' })">Reportar</button>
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
import { REPORT_REASONS, contactLink, postShareText, postUrl, priceLabel, timeAgo, typeMeta, type PostType } from '~/utils/community'

definePageMeta({ layout: false })

interface PostDetail {
  id: string; type: PostType; title: string; body: string | null; priceUsd: number | null
  municipality: string; parish: string | null; status: string; createdAt: string; authorName: string
  isAuthor: boolean; reviewReason: string | null; whatsapp: string | null
  comments: { id: string; body: string; createdAt: string; authorName: string; mine: boolean }[]
}

const route = useRoute()
const { get, post: apiPost, put, del } = useApi()
const { isAuthenticated } = useAuth()
const { confirm } = useConfirm()
const layout = computed(() => (isAuthenticated.value ? 'default' : 'public'))
const id = String(route.params.id)

const post = ref<PostDetail | null>(null)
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

async function resolve() {
  try {
    await put(`/community/posts/${id}/resolve`, {})
    await load()
  } catch (e) {
    msg.value = getApiErrorMessage(e, 'No se pudo actualizar.')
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

onMounted(load)
</script>
