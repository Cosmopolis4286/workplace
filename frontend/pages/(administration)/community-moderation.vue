<template>
  <div class="space-y-6">
    <PageHeader
      title="Moderación de Nexo"
      description="Publicaciones y comentarios que esperan revisión: los marcó el filtro (política, religión, enlaces) o varios vecinos los reportaron."
      :icon="ShieldCheckIcon"
      :breadcrumb="[{ label: 'Moderación de Nexo' }]"
    />

    <p v-if="error" class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{{ error }}</p>

    <section class="card-premium p-6 space-y-3">
      <h2 class="font-semibold text-gray-900">Publicaciones ({{ posts.length }})</h2>
      <p v-if="!loading && !posts.length" class="text-sm text-gray-500">No hay publicaciones por revisar.</p>
      <ul class="space-y-3">
        <li v-for="p in posts" :key="p.id" class="rounded-xl border border-gray-100 p-4">
          <p class="text-xs text-gray-500">{{ typeMeta(p.type).label }} · {{ p.municipality }} · {{ p.authorName }} · {{ timeAgo(p.createdAt) }}</p>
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

    <section class="card-premium p-6 space-y-3">
      <h2 class="font-semibold text-gray-900">Comentarios ocultos ({{ comments.length }})</h2>
      <p v-if="!loading && !comments.length" class="text-sm text-gray-500">No hay comentarios por revisar.</p>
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
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ShieldCheckIcon } from '@heroicons/vue/24/outline'
import { useApi } from '~/composables/core/useApi'
import { useConfirm } from '~/composables/ui/useConfirm'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { timeAgo, typeMeta } from '~/utils/community'

definePageMeta({ layout: 'default' })

interface QueuePost { id: string; type: string; title: string; body: string | null; municipality: string; createdAt: string; reviewReason: string | null; reports: number; authorName: string }
interface QueueComment { id: string; body: string; createdAt: string; reports: number; authorName: string }

const { get, put } = useApi()
const { confirm } = useConfirm()
const posts = ref<QueuePost[]>([])
const comments = ref<QueueComment[]>([])
const loading = ref(true)
const error = ref('')

async function load() {
  try {
    const res = await get<{ data: { posts: QueuePost[]; comments: QueueComment[] } }>('/community/moderation')
    posts.value = res.data.posts
    comments.value = res.data.comments
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo cargar la cola de moderación')
  } finally {
    loading.value = false
  }
}

async function approvePost(p: QueuePost) {
  try {
    await put(`/community/moderation/posts/${p.id}`, { action: 'APPROVE' })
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
        await put(`/community/moderation/posts/${p.id}`, { action: 'REMOVE', reason: reason?.trim() || undefined })
        posts.value = posts.value.filter(x => x.id !== p.id)
      } catch (e) {
        return getApiErrorMessage(e, 'No se pudo retirar')
      }
    },
  })
}

async function decideComment(c: QueueComment, action: 'APPROVE' | 'REMOVE') {
  try {
    await put(`/community/moderation/comments/${c.id}`, { action })
    comments.value = comments.value.filter(x => x.id !== c.id)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo completar')
  }
}

onMounted(load)
</script>
