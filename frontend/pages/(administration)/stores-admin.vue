<template>
  <div class="p-6 max-w-6xl mx-auto space-y-6">
    <PageHeader
      title="Tiendas y perfiles públicos"
      description="Qué tiendas están publicadas u ocultas, de quién son y con qué plan. Solo lectura."
      :icon="BuildingStorefrontIcon"
      :breadcrumb="[{ label: 'Personas' }]"
      :stats="headerStats"
    />

    <div class="flex flex-wrap gap-3">
      <input
        v-model="search"
        type="search"
        class="input-field flex-1 min-w-[220px]"
        placeholder="Buscar por tienda, enlace, dueño o correo"
        @input="onSearch"
      >
      <select v-model="visibility" class="input-field w-auto" @change="page = 1; load()">
        <option value="">Todas</option>
        <option value="PUBLIC">Públicas</option>
        <option value="HIDDEN">Ocultas</option>
      </select>
    </div>

    <p v-if="error" class="text-sm text-red-600">{{ error }}</p>

    <div v-if="loading" class="space-y-3">
      <div v-for="i in 4" :key="i" class="h-16 bg-gray-100 rounded-2xl animate-pulse" />
    </div>

    <div v-else-if="items.length === 0" class="bg-white rounded-2xl border border-gray-200 p-12 text-center">
      <p class="text-sm text-gray-500">No hay tiendas con esos filtros.</p>
    </div>

    <div v-else class="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100">
      <div v-for="s in items" :key="s.id" class="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="text-sm font-bold text-gray-900 truncate">{{ s.name }}</p>
          <p class="text-xs text-gray-500 truncate">
            {{ s.owner.firstName }} {{ s.owner.lastName }} · {{ s.owner.email }}
          </p>
          <p class="text-xs text-gray-400">
            {{ [s.city, s.state].filter(Boolean).join(', ') || 'Sin ubicación' }}
            · {{ s.productsCount }} producto{{ s.productsCount === 1 ? '' : 's' }}
            · {{ s.reviewsCount }} reseña{{ s.reviewsCount === 1 ? '' : 's' }}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <span class="badge" :class="s.isPublic ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'">
            {{ s.isPublic ? 'Pública' : 'Oculta' }}
          </span>
          <span v-if="!s.owner.isActive" class="badge bg-red-100 text-red-700">Cuenta suspendida</span>
          <span class="badge bg-blue-50 text-blue-700">{{ s.planName || 'Sin plan' }}</span>
          <a
            v-if="s.slug && s.isPublic"
            :href="`/loja/${s.slug}`"
            target="_blank"
            rel="noopener"
            class="text-sm text-blue-600 hover:underline"
          >Ver tienda</a>
          <NuxtLink :to="`/users/${s.owner.id}`" class="text-sm text-blue-600 hover:underline">Ficha del dueño</NuxtLink>
        </div>
      </div>
    </div>

    <div v-if="totalPages > 1" class="flex items-center justify-center gap-3 text-sm">
      <button class="btn-secondary" :disabled="page <= 1" @click="page--; load()">Anterior</button>
      <span class="text-gray-500">Página {{ page }} de {{ totalPages }}</span>
      <button class="btn-secondary" :disabled="page >= totalPages" @click="page++; load()">Siguiente</button>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: ['auth'] })

import { ref, computed, onMounted } from 'vue'
import { BuildingStorefrontIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'

// El guard de rol (SUPERADMIN/ADMIN) vive en middleware/auth.ts (ADMIN_ONLY_ROUTES)
interface AdminStore {
  id: string
  name: string
  slug: string | null
  isPublic: boolean
  city: string | null
  state: string | null
  reviewsCount: number
  productsCount: number
  planName: string | null
  owner: { id: string; firstName: string; lastName: string; email: string; isActive: boolean }
}

const { get } = useApi()
const items = ref<AdminStore[]>([])
const loading = ref(true)
const error = ref<string | null>(null)
const search = ref('')
const visibility = ref('')
const page = ref(1)
const totalPages = ref(1)
const stats = ref({ public: 0, hidden: 0 })

const headerStats = computed(() => [
  { label: 'Públicas', value: stats.value.public },
  { label: 'Ocultas', value: stats.value.hidden },
])

async function load() {
  loading.value = true
  error.value = null
  try {
    const params = new URLSearchParams({ page: String(page.value), limit: '20' })
    if (search.value.trim()) params.set('search', search.value.trim())
    if (visibility.value) params.set('visibility', visibility.value)
    const res = await get<{ items: AdminStore[]; totalPages: number; stats: { public: number; hidden: number } }>(
      `/users/admin-stores?${params}`,
    )
    items.value = res.items
    totalPages.value = res.totalPages || 1
    stats.value = res.stats
  } catch {
    error.value = 'No se pudieron cargar las tiendas.'
  } finally {
    loading.value = false
  }
}

let timer: ReturnType<typeof setTimeout>
function onSearch() {
  clearTimeout(timer)
  timer = setTimeout(() => { page.value = 1; load() }, 350)
}

onMounted(load)
</script>
