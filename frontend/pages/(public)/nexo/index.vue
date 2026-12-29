<template>
  <NuxtLayout :name="layout">
    <div class="max-w-3xl mx-auto px-4 py-6">
      <header class="mb-4">
        <h1 class="text-2xl sm:text-3xl font-black text-gray-900">Nexo · tu zona 🏘️</h1>
        <p class="text-sm text-gray-500 mt-1">
          Lo útil de {{ zone }}: pide ayuda, ofrece o vende, avisa algo importante y encuentra lo perdido.
          <button class="underline font-semibold" @click="editZone = !editZone">Cambiar zona</button>
          <template v-if="isAuthenticated"> · <NuxtLink to="/nexo/alertas" class="underline font-semibold">🔔 Mis alertas</NuxtLink></template>
        </p>
        <form v-if="editZone" class="mt-2 flex gap-2" @submit.prevent="applyZone">
          <input v-model="zoneInput" type="text" maxlength="80" placeholder="Municipio" aria-label="Municipio" class="min-w-0 flex-1 rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-workplace-red" />
          <button class="rounded-xl bg-gray-900 px-4 py-2 text-sm font-semibold text-white">Ver</button>
        </form>
      </header>

      <p v-if="disabled" class="rounded-2xl bg-amber-50 border border-amber-100 p-5 text-sm text-amber-800">
        Nexo todavía no está activo en tu zona. Muy pronto podrás ver aquí lo que pasa cerca de ti.
      </p>

      <template v-else>
        <section v-if="today && hasToday" class="mb-5 rounded-2xl border border-orange-100 bg-orange-50/60 p-4" aria-labelledby="hoy">
          <h2 id="hoy" class="font-bold text-gray-900 mb-2">Hoy en {{ zone }}</h2>
          <ul class="space-y-1.5 text-sm text-gray-700">
            <li v-for="n in today.notices" :key="n.id">📦 <strong>{{ n.commerceName }}:</strong> {{ n.text }} <span class="ml-1 text-xs text-gray-400">{{ timeAgo(n.createdAt) }}</span></li>
            <li v-for="l in today.lots" :key="l.id">
              🐟 <NuxtLink :to="`/lote/${l.id}`" class="font-semibold underline">{{ l.title }}</NuxtLink>
              <span class="text-xs text-gray-500"> · reservas hasta el {{ new Date(l.cutoffAt).toLocaleDateString('es-VE', { day: 'numeric', month: 'long' }) }}</span>
            </li>
            <li v-for="p in today.posts.slice(0, 3)" :key="p.id">
              {{ typeMeta(p.type).emoji }} <NuxtLink :to="`/nexo/${p.id}`" class="font-semibold underline">{{ p.title }}</NuxtLink>
              <span class="ml-1 text-xs text-gray-400">{{ timeAgo(p.createdAt) }}</span>
            </li>
          </ul>
          <p v-if="today.vtpUrl" class="mt-2 text-xs text-gray-500">
            ¿Necesitas transporte? <a :href="today.vtpUrl" target="_blank" rel="noopener noreferrer" class="underline font-semibold">Ver VTP</a>
          </p>
          <p class="mt-2 text-xs text-gray-500">
            ¿Buscas comida? <NuxtLink to="/comida" class="underline font-semibold">Ver locales</NuxtLink> ·
            <NuxtLink to="/explorar" class="underline font-semibold">comercios y servicios</NuxtLink>
          </p>
        </section>

        <p v-if="isCaptain" class="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Eres capitán de zona: <NuxtLink to="/nexo/capitan" class="font-semibold underline">revisar la cola</NuxtLink>
        </p>

        <div class="mb-4">
          <button v-if="!showForm" class="w-full rounded-2xl bg-workplace-red px-5 py-3.5 text-sm font-bold text-white hover:bg-red-700" @click="openForm">
            ＋ Publicar en Nexo
          </button>
          <CommunityPostForm v-else :municipality="zone" @created="onCreated" @cancel="showForm = false" />
          <p v-if="notice" class="mt-2 rounded-xl bg-green-50 px-3 py-2 text-sm text-green-800" role="status">{{ notice }}</p>
        </div>

        <div v-if="isAuthenticated" class="flex gap-2 mb-2" role="group" aria-label="Qué ver">
          <button
            class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
            :class="!followingOnly && !mineOnly ? 'bg-workplace-red text-white border-workplace-red' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'"
            :aria-pressed="!followingOnly && !mineOnly"
            @click="setScope(false)"
          >Mi zona</button>
          <button
            class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
            :class="followingOnly ? 'bg-workplace-red text-white border-workplace-red' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'"
            :aria-pressed="followingOnly"
            @click="setScope(true)"
          >Vecinos que sigo</button>
          <button
            class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
            :class="mineOnly ? 'bg-workplace-red text-white border-workplace-red' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'"
            :aria-pressed="mineOnly"
            @click="setMine"
          >Mis publicaciones</button>
        </div>

        <form v-if="!followingOnly && !mineOnly" class="mb-3 flex gap-2" role="search" @submit.prevent="applySearch">
          <input
            v-model="searchInput"
            type="search"
            maxlength="80"
            :placeholder="`Buscar en ${zone}: gas, plomero, bicicleta…`"
            aria-label="Buscar en Nexo"
            class="min-w-0 flex-1 rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-workplace-red"
          />
          <button class="rounded-xl bg-gray-900 px-4 py-2 text-sm font-semibold text-white">Buscar</button>
        </form>

        <ZoneAlerts v-if="!followingOnly && !mineOnly" :term="q" :zone="zone" />

        <div v-if="!followingOnly && !mineOnly" class="flex flex-wrap gap-2 mb-4" role="group" aria-label="Tipo de publicación">
          <button
            class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
            :class="!type && !seeking ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'"
            @click="setType('')"
          >Todo</button>
          <button
            v-for="t in POST_TYPES" :key="t.value"
            class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
            :class="type === t.value ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'"
            :aria-pressed="type === t.value"
            @click="setType(t.value)"
          >{{ t.emoji }} {{ t.label }}</button>
          <button
            class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
            :class="seeking ? 'bg-amber-500 text-white border-amber-500' : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'"
            :aria-pressed="seeking"
            title="Pedidos que llevan más de 2 días sin respuesta"
            @click="setSeeking"
          >👀 Se busca</button>
        </div>
        <p v-if="seeking" class="-mt-2 mb-4 text-xs text-gray-500">Pedidos de {{ zone }} que llevan más de 2 días sin respuesta. Si puedes ayudar, entra y responde.</p>

        <div v-if="error" class="rounded-xl bg-amber-50 border border-amber-100 p-4 text-sm text-amber-800 mb-4">
          No pudimos cargar las publicaciones. Revisa tu conexión.
          <button class="underline font-semibold ml-1" @click="load(true)">Reintentar</button>
        </div>

        <div v-if="loading && !items.length" class="space-y-3" aria-busy="true">
          <div v-for="n in 3" :key="n" class="h-24 rounded-2xl bg-gray-100 animate-pulse" />
        </div>

        <p v-else-if="!loading && !items.length && !error" class="rounded-2xl bg-white border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
          <template v-if="mineOnly">Todavía no has publicado nada. Toca «Publicar en Nexo» y cuéntale a tu zona.</template>
          <template v-else-if="q">
            No encontramos «{{ q }}» en {{ zone }}.
            <button class="underline font-semibold" @click="clearSearch">Quitar búsqueda</button> o publícalo tú para que te respondan.
          </template>
          <template v-else-if="followingOnly">Todavía no sigues a nadie o no han publicado. Entra a una publicación y toca «Seguir» en el vecino que te sirva.</template>
          <template v-else-if="seeking">No hay pedidos sin respuesta en {{ zone }}. ¡Buena señal!</template>
          <template v-else>Todavía no hay publicaciones{{ type ? ' de este tipo' : '' }} en {{ zone }}. ¡Sé el primero en publicar algo útil!</template>
        </p>

        <ul v-if="items.length" class="space-y-3">
          <li v-for="p in items" :key="p.id">
            <NuxtLink :to="`/nexo/${p.id}`" class="flex gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm hover:shadow-md transition-shadow">
              <img v-if="p.photos?.length" :src="assetSrc(p.photos[0])" :alt="`Foto de ${p.title}`" loading="lazy" class="h-20 w-20 flex-shrink-0 rounded-xl bg-gray-100 object-cover" />
              <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500">
                <span class="flex-shrink-0 whitespace-nowrap rounded-full bg-gray-100 px-2 py-0.5 font-semibold text-gray-700">{{ typeMeta(p.type).emoji }} {{ typeMeta(p.type).label }}</span>
                <span v-if="p.seeking" class="flex-shrink-0 whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">👀 Se busca</span>
                <span>{{ p.authorName }} · {{ [p.parish, p.municipality].filter(Boolean).join(', ') }} · {{ timeAgo(p.createdAt) }}</span>
              </div>
              <h2 class="mt-1.5 font-bold text-gray-900">{{ p.title }}</h2>
              <p v-if="p.body" class="mt-0.5 text-sm text-gray-600 line-clamp-2">{{ p.body }}</p>
              <p class="mt-1.5 text-xs text-gray-500">
                <span v-if="p.priceUsd != null" class="mr-2 font-bold text-gray-800">{{ priceLabel(p.priceUsd) }}</span>
                💬 {{ p.commentCount }} {{ p.commentCount === 1 ? 'respuesta' : 'respuestas' }}
                <span v-if="p.interestCount" class="ml-2">🙋 {{ interestCountLabel(p.interestCount) }}</span>
              </p>
              </div>
            </NuxtLink>
            <div v-if="mineOnly" class="mt-1.5 flex flex-wrap items-center gap-2 px-1">
              <span class="rounded-full px-2 py-0.5 text-xs font-semibold" :class="TONE_CLASS[lifecycle(p).tone]">{{ lifecycle(p).label }}</span>
              <button v-if="p.canRenew" class="rounded-lg bg-workplace-red px-3 py-1 text-xs font-semibold text-white hover:bg-red-700" @click="renewPost(p)">Renovar</button>
              <button v-if="p.status === 'OPEN'" class="rounded-lg border border-gray-200 bg-white px-3 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50" @click="resolvePost(p)">Ya está resuelto</button>
            </div>
          </li>
        </ul>

        <div v-if="nextCursor" class="mt-5 text-center">
          <button class="rounded-xl bg-white border border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50" :disabled="loading" @click="load(false)">
            {{ loading ? 'Cargando…' : 'Ver más' }}
          </button>
        </div>

        <p class="mt-8 text-center text-[11px] text-gray-400">Nexo es solo para lo útil de la zona. Sin política ni religión.</p>
      </template>
    </div>
  </NuxtLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { useAuth } from '~/composables/auth/useAuth'
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import { POST_TYPES, PILOT_MUNICIPALITY, interestCountLabel, lifecycle, priceLabel, timeAgo, typeMeta, type PostType } from '~/utils/community'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import ZoneAlerts from '~/components/community/ZoneAlerts.vue'

definePageMeta({ layout: false })
useHead({
  title: 'Nexo · lo útil de tu zona · WorkPlace',
  meta: [{ name: 'description', content: 'Pide ayuda, ofrece o vende, enterate de los avisos y encuentra lo perdido en tu zona.' }],
})

interface Post {
  id: string; type: PostType; title: string; body: string | null; priceUsd: number | null
  municipality: string; parish: string | null; createdAt: string; authorName: string; commentCount: number
  photos?: string[]
  status?: string; expiresAt?: string | null; canRenew?: boolean; interestCount?: number; seeking?: boolean
}

const TONE_CLASS = {
  green: 'bg-green-50 text-green-700',
  amber: 'bg-amber-50 text-amber-700',
  red: 'bg-red-50 text-red-700',
  gray: 'bg-gray-100 text-gray-600',
} as const
interface Today {
  enabled: boolean
  posts: Post[]
  notices: { id: string; text: string; commerceName: string; createdAt: string }[]
  lots: { id: string; title: string; origin: string; cutoffAt: string }[]
  vtpUrl?: string | null
}

const { get, put } = useApi()
const route = useRoute()
const { isAuthenticated, user } = useAuth()
const layout = computed(() => (isAuthenticated.value ? 'default' : 'public'))
const { getAssetUrl } = useAssetUrl()
const assetSrc = (p: string) => getAssetUrl(p, { width: 160 }) ?? ''
const followingOnly = ref(false)
const mineOnly = ref(false)
const searchInput = ref('')
const q = ref('')
const isCaptain = ref(false)

const ZONE_KEY = 'nexo_zone'
const zone = ref(PILOT_MUNICIPALITY)
const zoneInput = ref('')
const editZone = ref(false)
const type = ref<PostType | ''>('')
const seeking = ref(false)
const items = ref<Post[]>([])
const nextCursor = ref<string | null>(null)
const today = ref<Today | null>(null)
const loading = ref(false)
const error = ref(false)
const disabled = ref(false)
const showForm = ref(false)
const notice = ref('')

const hasToday = computed(() => !!today.value && (today.value.notices.length || today.value.lots.length || today.value.posts.length))

let requestId = 0
async function load(reset: boolean) {
  const id = ++requestId
  loading.value = true
  error.value = false
  try {
    if (mineOnly.value) {
      const mine = await get<{ data: Post[] }>('/community/mine')
      if (id !== requestId) return
      items.value = mine.data
      nextCursor.value = null
      return
    }
    const params = new URLSearchParams(followingOnly.value ? {} : { municipality: zone.value })
    if (type.value && !followingOnly.value) params.set('type', type.value)
    if (seeking.value && !followingOnly.value) params.set('seeking', '1')
    if (q.value && !followingOnly.value) params.set('q', q.value)
    if (!reset && nextCursor.value) params.set('cursor', nextCursor.value)
    const path = followingOnly.value ? '/community/following' : '/public/community/feed'
    const res = await get<{ enabled: boolean; data: Post[]; nextCursor: string | null }>(`${path}?${params}`)
    if (id !== requestId) return
    disabled.value = res.enabled === false
    items.value = reset ? res.data : [...items.value, ...res.data]
    nextCursor.value = res.nextCursor
  } catch {
    if (id === requestId) error.value = true
  } finally {
    if (id === requestId) loading.value = false
  }
}

async function loadToday() {
  try {
    today.value = await get<Today>(`/public/community/today?municipality=${encodeURIComponent(zone.value)}`)
  } catch {
    today.value = null
  }
}

function setType(t: PostType | '') { type.value = t; seeking.value = false; load(true) }
function setSeeking() { seeking.value = !seeking.value; type.value = ''; load(true) }
function setScope(onlyFollowing: boolean) { followingOnly.value = onlyFollowing; mineOnly.value = false; load(true) }
function setMine() { mineOnly.value = true; followingOnly.value = false; load(true) }
function applySearch() { q.value = searchInput.value.trim(); load(true) }
function clearSearch() { q.value = ''; searchInput.value = ''; load(true) }

async function renewPost(p: Post) {
  try {
    await put(`/community/posts/${p.id}/renew`, {})
    notice.value = 'Listo: tu publicación sigue vigente.'
    await load(true)
  } catch (e) {
    notice.value = getApiErrorMessage(e, 'No se pudo renovar.')
  }
}

async function resolvePost(p: Post) {
  // Si ya le respondieron, se cierra en el detalle para poder agradecer a quien ayudó.
  if (p.commentCount > 0) return navigateTo({ path: `/nexo/${p.id}`, query: { resolver: '1' } })
  try {
    await put(`/community/posts/${p.id}/resolve`, {})
    await load(true)
  } catch (e) {
    notice.value = getApiErrorMessage(e, 'No se pudo actualizar.')
  }
}
function applyZone() {
  const z = zoneInput.value.trim()
  if (!z) return
  zone.value = z
  if (import.meta.client) localStorage.setItem(ZONE_KEY, z)
  editZone.value = false
  load(true)
  loadToday()
}
function openForm() {
  if (!isAuthenticated.value) {
    navigateTo({ path: '/login', query: { redirect: '/nexo' } })
    return
  }
  notice.value = ''
  showForm.value = true
}
function onCreated(res: { id: string; inReview: boolean }) {
  showForm.value = false
  notice.value = res.inReview
    ? 'Tu publicación quedó en revisión: la verá la gente apenas la aprobemos.'
    : '¡Publicado! Compártelo por WhatsApp para que lo vean más vecinos.'
  if (!res.inReview) navigateTo(`/nexo/${res.id}`)
  else load(true)
}

onMounted(() => {
  const saved = localStorage.getItem(ZONE_KEY)
  const fromLink = typeof route.query.zona === 'string' ? route.query.zona.trim().slice(0, 80) : ''
  zone.value = fromLink || saved || user.value?.municipality || PILOT_MUNICIPALITY
  zoneInput.value = zone.value
  // Desde «Mis alertas» se llega con la búsqueda y la zona de la alerta ya puestas.
  if (typeof route.query.q === 'string') {
    q.value = route.query.q.trim().slice(0, 80)
    searchInput.value = q.value
  }
  load(true)
  loadToday()
  if (isAuthenticated.value) {
    get<{ data: { zones: unknown[] } }>('/community/captain/me')
      .then((r) => { isCaptain.value = r.data.zones.length > 0 })
      .catch(() => { isCaptain.value = false })
  }
})
</script>
