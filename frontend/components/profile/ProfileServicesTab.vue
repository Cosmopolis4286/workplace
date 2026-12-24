<template>
  <div>
    <div v-if="loading && services.length === 0" class="space-y-3">
      <div v-for="i in 3" :key="i" class="card-premium p-4 animate-pulse flex gap-4">
        <div class="h-16 w-16 bg-gray-200 rounded-xl flex-shrink-0" />
        <div class="flex-1 space-y-2 pt-1">
          <div class="h-4 bg-gray-200 rounded w-2/3" />
          <div class="h-3 bg-gray-200 rounded w-full" />
          <div class="h-3 bg-gray-200 rounded w-1/2" />
        </div>
      </div>
  </div>
  <div v-else-if="services.length === 0" class="text-center py-16 text-gray-400">
    <div class="text-5xl mb-3">🛠️</div>
    <p class="font-medium">Sin servicios publicados</p>
  </div>
  <div v-else class="space-y-3">
    <div
      v-for="srv in services"
      :key="srv.id"
      class="card-premium p-4 flex gap-4 hover:shadow-lg transition-all"
    >
      <div class="h-16 w-16 rounded-xl overflow-hidden bg-gray-100 flex-shrink-0">
        <img loading="lazy" decoding="async"
          v-if="srv.images?.[0]"
          :src="getAssetUrl(srv.images[0], { width: 320 }) ?? undefined"
          :alt="srv.name"
          class="h-full w-full object-cover"
        >
        <div v-else class="h-full w-full flex items-center justify-center text-gray-300">
          <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/>
          </svg>
        </div>
      </div>
      <div class="flex-1 min-w-0">
        <p class="font-bold text-gray-900 text-sm">{{ srv.name }}</p>
        <p v-if="srv.description" class="text-xs text-gray-500 mt-0.5 line-clamp-2">{{ srv.description }}</p>
        <div class="flex items-center gap-3 mt-2 flex-wrap">
          <span class="text-red-600 font-black text-sm">${{ new Intl.NumberFormat('es-CO').format(srv.price) }}<span class="text-gray-400 font-normal text-xs"> / {{ srv.priceUnit ?? 'servicio' }}</span></span>
          <span v-if="srv.category?.name" class="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">{{ srv.category.name }}</span>
        </div>
      </div>
      <div class="flex-shrink-0 flex items-center">
        <button
          v-if="!isOwnProfile"
          class="px-4 py-2 bg-red-600 text-white text-xs font-bold rounded-xl hover:bg-red-700 transition-colors"
          @click="emit('request', srv)"
        >
          Solicitar
        </button>
      </div>
    </div>
  </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  services: any[]
  loading: boolean
  isOwnProfile: boolean
}>()

const emit = defineEmits<{
  (e: 'request', service: any): void
}>()

const { getAssetUrl } = useAssetUrl()
</script>
