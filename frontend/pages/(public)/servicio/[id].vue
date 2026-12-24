<template>
  <NuxtLayout :name="layout">
    <div class="max-w-3xl mx-auto px-4 py-6">
      <div v-if="loading" class="card-premium p-6 animate-pulse space-y-3">
        <div class="h-48 bg-gray-200 rounded-xl" />
        <div class="h-6 bg-gray-200 rounded w-2/3" />
        <div class="h-4 bg-gray-200 rounded w-1/3" />
      </div>

      <div v-else-if="!service" class="card-premium p-12 text-center">
        <div class="text-5xl mb-4">🛠️</div>
        <h2 class="text-2xl font-bold text-gray-800 mb-2">Servicio no disponible</h2>
        <p class="text-gray-500 mb-6">Este servicio ya no está publicado o el link no es correcto.</p>
        <NuxtLink to="/search" class="inline-flex items-center gap-2 px-5 py-2.5 bg-workplace-red text-white rounded-xl font-semibold">
          Buscar servicios
        </NuxtLink>
      </div>

      <article v-else class="card-premium overflow-hidden">
        <img v-if="imageSrc" :src="imageSrc" :alt="service.name" class="w-full h-56 object-cover">
        <div class="p-6 space-y-4">
          <div>
            <h1 class="text-2xl font-black text-gray-900">{{ service.name }}</h1>
            <p v-if="service.category" class="text-sm text-gray-500 mt-1">{{ service.category.name }}</p>
          </div>

          <p v-if="service.price" class="text-lg font-bold text-gray-900">
            {{ service.price }} <span v-if="service.priceUnit" class="text-sm font-normal text-gray-500">/ {{ service.priceUnit }}</span>
          </p>
          <p v-if="service.description" class="text-sm text-gray-700 whitespace-pre-line">{{ service.description }}</p>

          <div class="flex flex-wrap gap-2 text-xs">
            <span v-for="m in serviceModalityLabels(service.modalities)" :key="m" class="rounded-full bg-gray-100 px-3 py-1 font-medium text-gray-600">{{ m }}</span>
            <span v-if="service.duration" class="rounded-full bg-blue-50 px-3 py-1 font-medium text-blue-700">⏱ {{ formatServiceDuration(service.duration) }} estimados</span>
            <span v-if="service.user.completedCount" class="rounded-full bg-green-50 px-3 py-1 font-medium text-green-700">
              ✓ {{ service.user.completedCount }} {{ service.user.completedCount === 1 ? 'trabajo completado' : 'trabajos completados' }}
            </span>
          </div>

          <div class="flex items-center gap-3 border-t border-gray-100 pt-4">
            <div class="min-w-0 flex-1">
              <p class="text-sm font-semibold text-gray-900 truncate">{{ providerName }}</p>
              <p v-if="service.user.rating" class="text-xs text-gray-500">
                ★ {{ service.user.rating.toFixed(1) }} · {{ service.user.reviewsCount }} reseñas
              </p>
            </div>
            <NuxtLink
              v-if="service.user.username"
              :to="`/p/${service.user.username}`"
              class="text-xs font-semibold text-gray-500 hover:text-gray-800"
            >Ver perfil</NuxtLink>
          </div>

          <p v-if="isOwn" class="text-sm text-gray-500">Este es tu propio servicio.</p>
          <div class="flex flex-wrap items-center gap-2">
            <button
              v-if="!isOwn"
              class="w-full sm:w-auto px-6 py-3 rounded-xl bg-workplace-red text-white font-semibold hover:bg-red-700 transition-colors"
              @click="requestService"
            >
              {{ isAuthenticated ? 'Consultar al prestador' : 'Inicia sesión para consultar' }}
            </button>
            <a
              :href="whatsappShare"
              target="_blank"
              rel="noopener"
              class="inline-flex items-center justify-center gap-1.5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-semibold text-green-700 hover:bg-green-100"
            >Compartir por WhatsApp</a>
            <button
              type="button"
              class="rounded-xl border border-gray-200 px-4 py-3 text-sm font-semibold text-gray-600 hover:bg-gray-50"
              @click="copyLink"
            >{{ copied ? '¡Enlace copiado!' : 'Copiar enlace' }}</button>
          </div>
          <p v-if="!isOwn" class="text-xs text-gray-400">Primero envías una consulta sin costo; la contratación se formaliza después, en el chat.</p>
        </div>
      </article>

      <CatalogServiceRequestModal v-model="showModal" :service="service" @success="onSuccess" />
      <p v-if="sent" class="mt-4 text-sm text-green-700 text-center">Consulta enviada. Sigue la respuesta en <NuxtLink to="/service-requests?view=inquiries&as=client" class="underline">Mis consultas</NuxtLink>.</p>
    </div>
  </NuxtLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { useAuth } from '~/composables/auth/useAuth'
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import { formatServiceDuration, serviceModalityLabels } from '~/utils/serviceFormat'
import { shareServiceMessage } from '~/utils/shareLinks'
import type { CatalogService } from '~/composables/services/useServices'

// Dirección estable de un servicio publicado: sirve para compartirlo y para
// "pedir de nuevo" desde el dashboard. Se puede ver sin sesión; solicitarlo la pide.
definePageMeta({ layout: false })

const route = useRoute()
const { get } = useApi()
const { isAuthenticated, user } = useAuth()
const { getAssetUrl } = useAssetUrl()

const service = ref<CatalogService | null>(null)
const loading = ref(true)
const showModal = ref(false)
const sent = ref(false)
const copied = ref(false)
const pageUrl = computed(() => (import.meta.client ? `${window.location.origin}/servicio/${encodeURIComponent(String(route.params.id))}` : ''))
const whatsappShare = computed(() =>
  `https://wa.me/?text=${encodeURIComponent(shareServiceMessage(service.value?.name, pageUrl.value))}`,
)
async function copyLink() {
  try {
    await navigator.clipboard.writeText(pageUrl.value)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2500)
  } catch { /* sin portapapeles: el enlace sigue en la barra del navegador */ }
}

const layout = computed(() => (isAuthenticated.value ? 'default' : 'public'))
const imageSrc = computed(() => getAssetUrl(service.value?.images?.[0], { width: 960 }))
const isOwn = computed(() => !!user.value && service.value?.user.id === user.value.id)
const providerName = computed(() =>
  service.value ? `${service.value.user.firstName} ${service.value.user.lastName}`.trim() : ''
)

useHead({ title: () => (service.value ? `${service.value.name} · WorkPlace` : 'Servicio · WorkPlace') })

function requestService() {
  if (!isAuthenticated.value) {
    navigateTo({ path: '/login', query: { redirect: route.fullPath } })
    return
  }
  showModal.value = true
}

function onSuccess() {
  sent.value = true
}

onMounted(async () => {
  try {
    service.value = await get<CatalogService>(`/services/catalog/${encodeURIComponent(String(route.params.id))}`)
  } catch {
    service.value = null
  } finally {
    loading.value = false
  }
})
</script>
