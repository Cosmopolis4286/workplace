<template>
  <NuxtLayout :name="layout">
    <div class="max-w-2xl mx-auto px-4 py-6">
      <NuxtLink to="/nexo" class="text-sm text-gray-500 hover:text-gray-800">← Volver a Nexo</NuxtLink>

      <div v-if="loading" class="mt-4 h-32 rounded-2xl bg-gray-100 animate-pulse" aria-busy="true" />
      <p v-else-if="missing" class="mt-4 rounded-2xl bg-white border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
        No encontramos a este vecino.
      </p>

      <template v-else-if="n">
        <section class="mt-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <div class="flex items-center gap-3">
            <div class="flex h-14 w-14 items-center justify-center rounded-full bg-orange-100 text-xl font-black text-orange-600" aria-hidden="true">{{ n.name.charAt(0).toUpperCase() }}</div>
            <div class="min-w-0">
              <h1 class="text-xl font-black text-gray-900">{{ n.name }}</h1>
              <p class="text-xs text-gray-500">{{ [n.parish, n.municipality].filter(Boolean).join(', ') }} · vecino desde {{ memberSince(n.memberSince) }}</p>
            </div>
          </div>
          <p v-if="tierLabel(n.tier)" class="mt-3 inline-block rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700">{{ tierLabel(n.tier) }} · {{ n.helpfulCount }} {{ n.helpfulCount === 1 ? 'vez' : 'veces' }}</p>
          <p v-else class="mt-3 text-xs text-gray-500">Todavía no le han marcado ninguna respuesta como «me ayudó».</p>
          <p class="mt-1 text-xs text-gray-500">{{ n.followers }} {{ n.followers === 1 ? 'vecino lo sigue' : 'vecinos lo siguen' }}</p>
          <button v-if="isAuthenticated && !n.isMe" class="mt-3 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50" @click="toggleFollow">
            {{ n.following ? '✓ Siguiendo' : '＋ Seguir' }}
          </button>
          <p v-else-if="!isAuthenticated" class="mt-3 text-xs text-gray-500">
            <NuxtLink :to="{ path: '/login', query: { redirect: route.fullPath } }" class="underline font-semibold">Entra</NuxtLink> para seguir a este vecino.
          </p>
          <p v-if="msg" class="mt-2 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800" role="status">{{ msg }}</p>
        </section>

        <h2 class="mt-5 mb-2 font-bold text-gray-900">Publicaciones activas</h2>
        <p v-if="!n.posts.length" class="text-sm text-gray-500">No tiene publicaciones activas.</p>
        <ul v-else class="space-y-3">
          <li v-for="p in n.posts" :key="p.id">
            <NuxtLink :to="`/nexo/${p.id}`" class="block rounded-2xl border border-gray-100 bg-white p-4 shadow-sm hover:shadow-md transition-shadow">
              <p class="text-xs text-gray-500">{{ typeMeta(p.type).emoji }} {{ typeMeta(p.type).label }} · {{ timeAgo(p.createdAt) }}</p>
              <p class="mt-1 font-bold text-gray-900">{{ p.title }}</p>
              <p v-if="p.priceUsd != null" class="text-sm font-bold text-gray-800">{{ priceLabel(p.priceUsd) }}</p>
            </NuxtLink>
          </li>
        </ul>
      </template>
    </div>
  </NuxtLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useApi } from '~/composables/core/useApi'
import { useAuth } from '~/composables/auth/useAuth'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { memberSince, priceLabel, tierLabel, timeAgo, typeMeta, type HelpfulTier, type PostType } from '~/utils/community'

definePageMeta({ layout: false })
useHead({ title: 'Vecino · Nexo · WorkPlace' })

interface Neighbor {
  id: string; name: string; municipality: string | null; parish: string | null; memberSince: string
  helpfulCount: number; tier: HelpfulTier; followers: number; isMe: boolean; following: boolean
  posts: { id: string; type: PostType; title: string; priceUsd: number | null; createdAt: string }[]
}

const route = useRoute()
const { get, put, del } = useApi()
const { isAuthenticated } = useAuth()
const layout = computed(() => (isAuthenticated.value ? 'default' : 'public'))
const n = ref<Neighbor | null>(null)
const loading = ref(true)
const missing = ref(false)
const msg = ref('')

async function load() {
  try {
    n.value = (await get<{ data: Neighbor }>(`/public/community/neighbors/${String(route.params.id)}`)).data
  } catch {
    missing.value = true
  } finally {
    loading.value = false
  }
}

async function toggleFollow() {
  if (!n.value) return
  msg.value = ''
  try {
    const next = !n.value.following
    if (next) await put(`/community/neighbors/${n.value.id}/follow`, {})
    else await del(`/community/neighbors/${n.value.id}/follow`)
    n.value.following = next
    n.value.followers += next ? 1 : -1
  } catch (e) {
    msg.value = getApiErrorMessage(e, 'No se pudo actualizar.')
  }
}

onMounted(load)
</script>
