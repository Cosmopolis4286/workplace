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
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="font-semibold text-gray-900">Cómo va el piloto</h2>
        <label class="flex items-center gap-2 text-xs text-gray-500">
          Últimos
          <select v-model.number="metricDays" class="rounded-lg border border-gray-200 px-2 py-1 text-xs" @change="loadMetrics">
            <option :value="7">7 días</option>
            <option :value="28">28 días</option>
            <option :value="90">90 días</option>
          </select>
        </label>
      </div>
      <p v-if="!metrics" class="text-sm text-gray-500">Cargando…</p>
      <dl v-else class="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div v-for="m in metricCards" :key="m.label" class="rounded-xl bg-gray-50 p-3">
          <dt class="text-xs text-gray-500">{{ m.label }}</dt>
          <dd class="text-xl font-bold text-gray-900">{{ m.value }}</dd>
          <p class="text-[11px] text-gray-400">{{ m.hint }}</p>
        </div>
      </dl>
    </section>

    <section class="card-premium p-6 space-y-3">
      <h2 class="font-semibold text-gray-900">Capitanes de zona ({{ captains.length }})</h2>
      <p class="text-sm text-gray-500">
        Vecinos de confianza que revisan la cola de su zona desde <span class="font-semibold">/nexo/capitan</span>. Solo ven el
        primer nombre de los autores y no pueden moderar lo suyo. Dejar la parroquia vacía cubre todo el municipio.
      </p>
      <form class="grid gap-2 sm:grid-cols-4" @submit.prevent="addCaptain">
        <input v-model="capEmail" type="email" required placeholder="Correo del vecino" aria-label="Correo del capitán" class="rounded-lg border border-gray-200 px-3 py-2 text-sm sm:col-span-2" />
        <input v-model="capMunicipality" required placeholder="Municipio" aria-label="Municipio" class="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
        <input v-model="capParish" placeholder="Parroquia (opcional)" aria-label="Parroquia" class="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
        <button type="submit" :disabled="capSaving" class="rounded-lg bg-gray-900 px-3 py-2 text-sm font-semibold text-white hover:bg-gray-700 disabled:opacity-50 sm:col-span-4 sm:justify-self-start">Designar capitán</button>
      </form>
      <p v-if="capError" class="text-sm text-red-700" role="alert">{{ capError }}</p>
      <ul class="divide-y divide-gray-100">
        <li v-for="c in captains" :key="c.id" class="flex items-center justify-between gap-3 py-2 text-sm">
          <span><span class="font-semibold text-gray-900">{{ c.name }}</span> <span class="text-gray-500">· {{ c.email }}</span><br /><span class="text-xs text-gray-500">{{ zoneLabel(c) }}</span></span>
          <button class="text-xs font-semibold text-red-600 hover:underline" @click="removeCaptain(c)">Quitar</button>
        </li>
      </ul>
      <p v-if="!captains.length" class="text-sm text-gray-500">Todavía no hay capitanes.</p>
    </section>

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
import { computed, onMounted, ref } from 'vue'
import { ShieldCheckIcon } from '@heroicons/vue/24/outline'
import { useApi } from '~/composables/core/useApi'
import { useConfirm } from '~/composables/ui/useConfirm'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { timeAgo, typeMeta, zoneLabel } from '~/utils/community'

definePageMeta({ layout: 'default' })

interface QueuePost { id: string; type: string; title: string; body: string | null; municipality: string; createdAt: string; reviewReason: string | null; reports: number; authorName: string }
interface QueueComment { id: string; body: string; createdAt: string; reports: number; authorName: string }

const { get, put, post, del } = useApi()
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

interface Captain { id: string; municipality: string; parish: string; name: string; email: string }
interface Metrics {
  windowDays: number; posts: number; authors: number; repeatRate: number; needPosts: number; needAnswered: number
  answerRate: number; medianFirstReplyMin: number; reports: number; reportsPer100Posts: number; helpfulMarks: number; pendingReview: number
}
const metrics = ref<Metrics | null>(null)
const metricDays = ref(28)
const captains = ref<Captain[]>([])
const capEmail = ref('')
const capMunicipality = ref('Casacoima')
const capParish = ref('')
const capSaving = ref(false)
const capError = ref('')

function minutesLabel(m: number): string {
  if (!m) return '—'
  if (m < 60) return `${m} min`
  const h = Math.round(m / 6) / 10
  return `${h} h`
}

const metricCards = computed(() => {
  const m = metrics.value
  if (!m) return []
  return [
    { label: 'Pedidos con respuesta', value: m.needPosts ? `${m.answerRate}%` : '—', hint: `${m.needAnswered} de ${m.needPosts} (sin contar al autor)` },
    { label: 'Primera respuesta (mediana)', value: minutesLabel(m.medianFirstReplyMin), hint: 'tiempo hasta que alguien contesta' },
    { label: 'Vuelven a publicar', value: m.authors ? `${m.repeatRate}%` : '—', hint: `${m.authors} vecinos publicaron` },
    { label: 'Publicaciones', value: String(m.posts), hint: `${m.helpfulMarks} marcadas «me ayudó»` },
    { label: 'Reportes cada 100', value: m.posts ? String(m.reportsPer100Posts) : '—', hint: `${m.reports} reportes en total` },
    { label: 'Esperando revisión', value: String(m.pendingReview), hint: 'ahora mismo' },
  ]
})

async function loadMetrics() {
  try {
    metrics.value = (await get<{ data: Metrics }>(`/community/moderation/metrics?days=${metricDays.value}`)).data
  } catch {
    metrics.value = null
  }
}

async function loadCaptains() {
  try {
    captains.value = (await get<{ data: Captain[] }>('/community/moderation/captains')).data
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo cargar la lista de capitanes')
  }
}

async function addCaptain() {
  capSaving.value = true
  capError.value = ''
  try {
    await post('/community/moderation/captains', { email: capEmail.value, municipality: capMunicipality.value, parish: capParish.value || undefined })
    capEmail.value = ''
    capParish.value = ''
    await loadCaptains()
  } catch (e) {
    capError.value = getApiErrorMessage(e, 'No se pudo designar')
  } finally {
    capSaving.value = false
  }
}

async function removeCaptain(c: Captain) {
  await confirm({
    title: 'Quitar capitán',
    message: `${c.name} dejará de revisar la cola de ${zoneLabel(c)}.`,
    confirmText: 'Quitar',
    variant: 'danger',
    onConfirm: async () => {
      try {
        await del(`/community/moderation/captains/${c.id}`)
        captains.value = captains.value.filter(x => x.id !== c.id)
      } catch (e) {
        return getApiErrorMessage(e, 'No se pudo quitar')
      }
    },
  })
}

onMounted(() => { load(); loadMetrics(); loadCaptains() })
</script>
