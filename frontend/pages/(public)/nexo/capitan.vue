<template>
  <NuxtLayout name="default">
    <div class="mx-auto max-w-2xl space-y-5 px-4 py-6">
      <NuxtLink to="/nexo" class="text-sm text-gray-500 hover:text-gray-800">← Volver a Nexo</NuxtLink>
      <header>
        <h1 class="text-2xl font-bold text-gray-900">Capitán de zona</h1>
        <p v-if="zones.length" class="mt-1 text-sm text-gray-600">
          Revisas lo que quedó en revisión en: <strong>{{ zones.map(zoneLabel).join(' · ') }}</strong>.
          Decides sobre lo de tus vecinos; lo tuyo lo revisa otro capitán o la administración.
        </p>
      </header>

      <p v-if="error" class="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{{ error }}</p>
      <p v-if="forbidden" class="rounded-2xl bg-gray-50 px-4 py-6 text-sm text-gray-600">
        No eres capitán de ninguna zona. Si quieres ayudar a cuidar Nexo, pídeselo a la administración.
      </p>

      <template v-else>
        <section class="card-premium space-y-3 p-5">
          <h2 class="font-semibold text-gray-900">Publicaciones ({{ posts.length }})</h2>
          <p v-if="!loading && !posts.length" class="text-sm text-gray-500">Nada por revisar. ¡Buen trabajo! 🙌</p>
          <ul class="space-y-3">
            <li v-for="p in posts" :key="p.id" class="rounded-xl border border-gray-100 p-4">
              <p class="text-xs text-gray-500">{{ typeMeta(p.type).label }} · {{ p.authorName }} · {{ timeAgo(p.createdAt) }}</p>
              <p class="mt-1 font-semibold text-gray-900">{{ p.title }}</p>
              <p v-if="p.body" class="text-sm text-gray-600">{{ p.body }}</p>
              <p class="mt-1 text-xs text-amber-700">Motivo: {{ p.reviewReason || 'sin motivo' }} · {{ p.reports }} reportes</p>
              <div class="mt-2 flex gap-2">
                <button class="rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700" @click="approvePost(p)">Aprobar</button>
                <button class="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700" @click="removePost(p)">Retirar</button>
              </div>
            </li>
          </ul>
        </section>

        <section class="card-premium space-y-3 p-5">
          <h2 class="font-semibold text-gray-900">Comentarios ocultos ({{ comments.length }})</h2>
          <p v-if="!loading && !comments.length" class="text-sm text-gray-500">Nada por revisar.</p>
          <ul class="space-y-3">
            <li v-for="c in comments" :key="c.id" class="rounded-xl border border-gray-100 p-4">
              <p class="text-xs text-gray-500">{{ c.authorName }} · {{ timeAgo(c.createdAt) }} · {{ c.reports }} reportes</p>
              <p class="mt-1 text-sm text-gray-800">{{ c.body }}</p>
              <div class="mt-2 flex gap-2">
                <button class="rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700" @click="decideComment(c, 'APPROVE')">Aprobar</button>
                <button class="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700" @click="decideComment(c, 'REMOVE')">Eliminar</button>
              </div>
            </li>
          </ul>
        </section>
      </template>
    </div>
  </NuxtLayout>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { useAuth } from '~/composables/auth/useAuth'
import { useConfirm } from '~/composables/ui/useConfirm'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { timeAgo, typeMeta, zoneLabel, type Zone } from '~/utils/community'

definePageMeta({ layout: false })
useHead({ title: 'Capitán de zona · Nexo · WorkPlace', meta: [{ name: 'robots', content: 'noindex' }] })

interface QueuePost { id: string; type: string; title: string; body: string | null; createdAt: string; reviewReason: string | null; reports: number; authorName: string }
interface QueueComment { id: string; body: string; createdAt: string; reports: number; authorName: string }

const { get, put } = useApi()
const { isAuthenticated } = useAuth()
const { confirm } = useConfirm()
const zones = ref<Zone[]>([])
const posts = ref<QueuePost[]>([])
const comments = ref<QueueComment[]>([])
const loading = ref(true)
const error = ref('')
const forbidden = ref(false)

async function load() {
  if (!isAuthenticated.value) {
    navigateTo({ path: '/login', query: { redirect: '/nexo/capitan' } })
    return
  }
  try {
    const res = await get<{ data: { posts: QueuePost[]; comments: QueueComment[]; zones: Zone[] } }>('/community/captain/queue')
    posts.value = res.data.posts
    comments.value = res.data.comments
    zones.value = res.data.zones
  } catch (e) {
    const status = (e as { statusCode?: number; status?: number })?.statusCode ?? (e as { status?: number })?.status
    if (status === 403) forbidden.value = true
    else error.value = getApiErrorMessage(e, 'No se pudo cargar la cola')
  } finally {
    loading.value = false
  }
}

async function approvePost(p: QueuePost) {
  try {
    await put(`/community/captain/posts/${p.id}`, { action: 'APPROVE' })
    posts.value = posts.value.filter(x => x.id !== p.id)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo aprobar')
  }
}

async function removePost(p: QueuePost) {
  await confirm({
    title: 'Retirar publicación',
    message: `«${p.title}» dejará de verse y avisaremos a su autor.`,
    confirmText: 'Retirar',
    variant: 'danger',
    reason: { label: 'Motivo (lo verá el autor)', placeholder: 'Ej.: es política, no corresponde a Nexo', maxLength: 200 },
    onConfirm: async (reason) => {
      try {
        await put(`/community/captain/posts/${p.id}`, { action: 'REMOVE', reason: reason?.trim() || undefined })
        posts.value = posts.value.filter(x => x.id !== p.id)
      } catch (e) {
        return getApiErrorMessage(e, 'No se pudo retirar')
      }
    },
  })
}

async function decideComment(c: QueueComment, action: 'APPROVE' | 'REMOVE') {
  try {
    await put(`/community/captain/comments/${c.id}`, { action })
    comments.value = comments.value.filter(x => x.id !== c.id)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo completar')
  }
}

onMounted(load)
</script>
