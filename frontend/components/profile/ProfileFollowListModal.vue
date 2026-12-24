<template>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="mode"
        class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/50"
        @click.self="emit('close')"
      >
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-sm max-h-[70vh] flex flex-col overflow-hidden">
          <div class="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <h3 class="font-bold text-gray-900">{{ mode === 'followers' ? 'Seguidores' : 'Siguiendo' }}</h3>
            <button @click="emit('close')"><XMarkIcon class="h-5 w-5 text-gray-400" /></button>
          </div>
          <div class="overflow-y-auto flex-1 divide-y divide-gray-50">
            <div v-if="loading" class="p-4 text-center text-gray-400 text-sm">Cargando...</div>
            <div v-for="u in users" :key="u.id" class="flex items-center gap-3 px-5 py-3 hover:bg-gray-50">
              <div class="h-9 w-9 rounded-full overflow-hidden flex-shrink-0 bg-gradient-to-br from-workplace-red to-red-700 flex items-center justify-center">
                <img v-if="u.avatar" loading="lazy" decoding="async" :src="getAssetUrl(u.avatar, { width: 160 }) ?? ''" class="h-full w-full object-cover">
                <span v-else class="text-white text-sm font-bold">{{ u.firstName[0] }}</span>
              </div>
              <div class="flex-1 min-w-0">
                <p class="font-semibold text-gray-900 text-sm truncate">{{ u.firstName }} {{ u.lastName }}</p>
                <p v-if="u.username" class="text-xs text-gray-400">@{{ u.username }}</p>
              </div>
              <NuxtLink v-if="u.username" :to="`/p/${u.username}`" class="text-xs text-workplace-red font-medium hover:underline" @click="emit('close')">
                Ver
              </NuxtLink>
            </div>
            <button
              v-if="hasMore && !loading"
              class="w-full px-5 py-3 text-sm font-semibold text-workplace-red hover:bg-gray-50"
              @click="emit('load-more')"
            >Cargar más</button>
            <div v-if="!loading && users.length === 0" class="p-6 text-center text-gray-400 text-sm">
              {{ mode === 'followers' ? 'Sin seguidores aún' : 'No sigue a nadie aún' }}
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
interface FollowUser {
  id: string
  username?: string
  firstName: string
  lastName: string
  avatar?: string
}

defineProps<{
  /** null = modal cerrado */
  mode: 'followers' | 'following' | null
  users: FollowUser[]
  loading: boolean
  hasMore: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'load-more'): void
}>()

const { getAssetUrl } = useAssetUrl()
</script>
