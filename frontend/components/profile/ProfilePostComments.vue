<template>
  <!-- Comments list -->
  <div class="flex-1 overflow-y-auto min-h-0 px-5 py-4 space-y-4">
    <!-- Skeleton -->
    <div v-if="loadingComments" class="space-y-4">
      <div v-for="i in 4" :key="i" class="flex gap-3 animate-pulse">
        <div class="h-8 w-8 rounded-full bg-gray-200 flex-shrink-0" />
        <div class="flex-1 space-y-2 pt-1">
          <div class="h-3 bg-gray-200 rounded-full w-28" />
          <div class="h-3 bg-gray-200 rounded-full w-3/4" />
        </div>
      </div>
    </div>

    <!-- Empty -->
    <div v-else-if="postComments.length === 0" class="flex flex-col items-center justify-center py-10 text-gray-300">
      <svg class="h-10 w-10 mb-2 opacity-50" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/>
      </svg>
      <p class="text-sm font-medium">Sin comentarios aún</p>
      <p class="text-xs mt-0.5">¡Sé el primero en comentar!</p>
    </div>

    <!-- Comment items -->
    <div
      v-for="comment in postComments"
      :key="comment.id"
      class="flex gap-3 group/comment"
    >
      <!-- Avatar -->
      <div class="h-8 w-8 rounded-full overflow-hidden flex-shrink-0 bg-gradient-to-br from-workplace-red to-red-700 flex items-center justify-center ring-2 ring-white shadow-sm">
        <img loading="lazy" decoding="async" v-if="comment.user.avatar" :src="avatarSrc(comment.user.avatar)" class="h-full w-full object-cover">
        <span v-else class="text-white text-xs font-bold">{{ comment.user.firstName[0] }}</span>
      </div>

      <div class="flex-1 min-w-0">
        <!-- Edit mode -->
        <template v-if="editingCommentId === comment.id">
          <div class="bg-gray-50 rounded-2xl p-3 border-2 border-workplace-red/20">
            <input
              v-model="editingCommentValue"
              class="w-full bg-transparent text-sm text-gray-800 focus:outline-none"
              autofocus
              @keydown.enter.prevent="saveEditComment(comment)"
              @keydown.escape="editingCommentId = null"
            >
          </div>
          <div class="flex gap-3 mt-1.5 pl-1">
            <button class="text-xs text-gray-400 hover:text-gray-700 font-medium transition-colors" @click="editingCommentId = null">Cancelar</button>
            <button
              :disabled="savingEditComment || !editingCommentValue.trim()"
              class="text-xs text-workplace-red font-bold hover:text-red-700 disabled:opacity-40 transition-colors"
              @click="saveEditComment(comment)"
            >Guardar</button>
          </div>
        </template>

        <!-- View mode -->
        <template v-else>
          <div class="bg-gray-50 rounded-2xl px-3.5 py-2.5 inline-block max-w-full">
            <NuxtLink
              v-if="comment.user.username"
              :to="`/p/${comment.user.username}`"
              class="text-xs font-bold text-gray-900 hover:text-workplace-red transition-colors"
              @click="emit('close')"
            >{{ comment.user.firstName }} {{ comment.user.lastName }}</NuxtLink>
            <span v-else class="text-xs font-bold text-gray-900">{{ comment.user.firstName }} {{ comment.user.lastName }}</span>
            <p class="text-sm text-gray-700 mt-0.5 leading-relaxed break-words">{{ comment.content }}</p>
          </div>
          <p class="text-[11px] text-gray-400 mt-1 pl-1">{{ formatDate(comment.createdAt) }}</p>
        </template>
      </div>

      <!-- Denunciar: comentarios de otras personas -->
      <button
        v-if="isAuthenticated && currentUser?.id !== comment.user.id"
        class="h-7 px-2 rounded-lg text-[11px] text-gray-300 hover:text-workplace-red hover:bg-red-50 opacity-0 group-hover/comment:opacity-100 focus:opacity-100 transition-opacity flex-shrink-0 self-start mt-1"
        title="Denunciar comentario"
        @click="reportingCommentId = comment.id"
      >Denunciar</button>

      <!-- Actions -->
      <div
        v-if="currentUser?.id === comment.user.id && editingCommentId !== comment.id"
        class="flex gap-0.5 opacity-0 group-hover/comment:opacity-100 transition-opacity flex-shrink-0 pt-1"
      >
        <button
          class="h-7 w-7 rounded-lg text-gray-300 hover:text-workplace-red hover:bg-red-50 flex items-center justify-center transition-colors"
          title="Editar"
          @click="startEditComment(comment)"
        >
          <svg class="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
        </button>
        <button
          class="h-7 w-7 rounded-lg text-gray-300 hover:text-red-500 hover:bg-red-50 flex items-center justify-center transition-colors"
          title="Eliminar"
          @click="handleDeleteComment(comment)"
        >
          <XMarkIcon class="h-3.5 w-3.5" />
        </button>
      </div>
    </div>

    <button
      v-if="commentsHasMore && !loadingComments"
      type="button"
      :disabled="loadingMoreComments"
      class="w-full rounded-xl border border-gray-200 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
      @click="loadMoreComments"
    >
      {{ loadingMoreComments ? 'Cargando...' : 'Ver más comentarios' }}
    </button>
  </div>

  <!-- Comment input -->
  <div v-if="isAuthenticated" class="px-5 py-4 border-t border-gray-100 flex-shrink-0">
    <div class="flex items-center gap-3">
      <div class="h-8 w-8 rounded-full overflow-hidden flex-shrink-0 bg-gradient-to-br from-workplace-red to-red-700 flex items-center justify-center ring-2 ring-white shadow-sm">
        <img v-if="currentUser?.avatar" :src="avatarSrc(currentUser.avatar)" class="h-full w-full object-cover">
        <span v-else class="text-white text-xs font-bold">{{ currentUser?.firstName?.[0] ?? '?' }}</span>
      </div>
      <div class="flex-1 flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-2xl px-4 py-2 focus-within:border-workplace-red focus-within:ring-4 focus-within:ring-workplace-red/10 transition-all">
        <input
          v-model="commentInput"
          type="text"
          class="flex-1 bg-transparent text-sm text-gray-800 placeholder-gray-400 focus:outline-none min-w-0"
          placeholder="Añade un comentario..."
          maxlength="1000"
          @keydown.enter.prevent="handleSendComment"
        >
        <button
          :disabled="!commentInput.trim() || sendingComment"
          class="text-workplace-red font-bold text-sm disabled:opacity-30 hover:text-red-700 transition-colors flex-shrink-0 flex items-center gap-1.5"
          @click="handleSendComment"
        >
          <span v-if="sendingComment" class="inline-block h-4 w-4 border-2 border-workplace-red border-t-transparent rounded-full animate-spin" />
          <template v-else>
            <svg class="h-4 w-4" fill="currentColor" viewBox="0 0 24 24"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>
          </template>
        </button>
      </div>
    </div>
  </div>

  <!-- Not logged in nudge -->
  <div v-else class="px-5 py-4 border-t border-gray-100 flex-shrink-0">
    <p class="text-xs text-gray-400 text-center">
      <NuxtLink to="/login" class="text-workplace-red font-semibold hover:underline">Inicia sesión</NuxtLink>
      para dar like y comentar
    </p>
  </div>

  <ReportProblemModal
    :model-value="!!reportingCommentId"
    entity-type="POST_COMMENT"
    :entity-id="reportingCommentId ?? undefined"
    @update:model-value="reportingCommentId = null"
  />
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { XMarkIcon } from '@heroicons/vue/24/outline'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { useProfiles, type PostComment } from '~/composables/users/useProfiles'
import { useAuth } from '~/composables/auth/useAuth'
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import ReportProblemModal from '~/components/modals/ReportProblemModal.vue'

// Comentarios de una publicación: lista paginada (30 en 30), crear, editar y
// borrar. Se muestra como dos bloques hermanos (lista con scroll + caja de
// texto) dentro de la columna de información del visor de publicaciones.
const props = defineProps<{ postId: string }>()
const emit = defineEmits<{
  /** El visor debe cerrarse (se navegó al perfil de quien comentó). */
  close: []
  /** +1 / -1 al crear o borrar un comentario, para el contador del visor. */
  'count-change': [delta: number]
}>()

const toast = useToast()
const { fetchComments, createComment, deleteComment, updateComment } = useProfiles()
const { user: currentUser, isAuthenticated } = useAuth()
const { getAssetUrl } = useAssetUrl()

function avatarSrc(av: string) {
  return getAssetUrl(av, { width: 160 }) ?? ''
}
function formatDate(iso: string) {
  return new Intl.DateTimeFormat('es', { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(iso))
}

const reportingCommentId = ref<string | null>(null)
const postComments = ref<PostComment[]>([])
const loadingComments = ref(false)
const commentInput = ref('')
const sendingComment = ref(false)
const editingCommentId = ref<string | null>(null)
const editingCommentValue = ref('')
const savingEditComment = ref(false)
// Página de comentarios ya cargada y si quedan más (se piden de 30 en 30).
const commentsPage = ref(1)
const commentsHasMore = ref(false)
const loadingMoreComments = ref(false)

async function loadComments(postId: string) {
  loadingComments.value = true
  commentsPage.value = 1
  commentsHasMore.value = false
  try {
    const res = await fetchComments(postId, 1)
    // Si el usuario cambió de publicación mientras cargaba, se descarta.
    if (props.postId !== postId) return
    postComments.value = res.data
    commentsHasMore.value = res.hasMore
  } catch (err: any) {
    toast.error('No se pudieron cargar los comentarios', getApiErrorMessage(err, 'No se pudieron cargar los comentarios'))
  } finally {
    if (props.postId === postId) loadingComments.value = false
  }
}

// Cada publicación abierta parte de cero.
watch(() => props.postId, (postId) => {
  postComments.value = []
  commentInput.value = ''
  editingCommentId.value = null
  loadComments(postId)
}, { immediate: true })

async function loadMoreComments() {
  const postId = props.postId
  if (loadingMoreComments.value || !commentsHasMore.value) return
  loadingMoreComments.value = true
  try {
    const res = await fetchComments(postId, commentsPage.value + 1)
    if (props.postId !== postId) return
    // Un comentario recién enviado ya está en la lista: no se duplica.
    const seen = new Set(postComments.value.map(c => c.id))
    postComments.value = [...postComments.value, ...res.data.filter(c => !seen.has(c.id))]
    commentsPage.value += 1
    commentsHasMore.value = res.hasMore
  } catch (err: any) {
    toast.error('No se pudieron cargar más comentarios', getApiErrorMessage(err, 'No se pudieron cargar más comentarios'))
  } finally {
    loadingMoreComments.value = false
  }
}

async function handleSendComment() {
  if (!commentInput.value.trim()) return
  const postId = props.postId
  sendingComment.value = true
  try {
    const c = await createComment(postId, commentInput.value.trim())
    if (props.postId !== postId) return
    postComments.value.push(c)
    commentInput.value = ''
    emit('count-change', 1)
  } catch (err: any) {
    toast.error('No se pudo enviar el comentario', getApiErrorMessage(err, 'No se pudo enviar el comentario'))
  } finally {
    sendingComment.value = false
  }
}

async function handleDeleteComment(comment: PostComment) {
  try {
    await deleteComment(props.postId, comment.id)
    postComments.value = postComments.value.filter(c => c.id !== comment.id)
    emit('count-change', -1)
  } catch (err: any) {
    toast.error('No se pudo eliminar el comentario', getApiErrorMessage(err, 'No se pudo eliminar el comentario'))
  }
}

function startEditComment(comment: PostComment) {
  editingCommentId.value = comment.id
  editingCommentValue.value = comment.content
}

async function saveEditComment(comment: PostComment) {
  if (!editingCommentValue.value.trim()) return
  savingEditComment.value = true
  try {
    const updated = await updateComment(comment.id, editingCommentValue.value.trim())
    const idx = postComments.value.findIndex(c => c.id === comment.id)
    if (idx !== -1) postComments.value[idx] = updated
    editingCommentId.value = null
  } finally {
    savingEditComment.value = false
  }
}
</script>
