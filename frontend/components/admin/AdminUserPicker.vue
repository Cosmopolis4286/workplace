<template>
  <div class="relative flex items-center gap-2">
    <label class="text-sm font-medium text-gray-700">Ver:</label>
    <span v-if="modelValue" class="badge bg-blue-50 text-blue-700 flex items-center gap-1">
      {{ modelValue.firstName }} {{ modelValue.lastName }}
      <button type="button" class="ml-1 font-bold" title="Volver a toda la plataforma" @click="emit('update:modelValue', null)">×</button>
    </span>
    <template v-else>
      <input
        v-model="search"
        type="search"
        class="input-field w-56"
        placeholder="Toda la plataforma · buscar usuario"
        @input="onSearch"
      >
      <ul
        v-if="results.length"
        class="absolute left-12 top-full z-20 mt-1 w-72 bg-white border border-gray-200 rounded-xl shadow-lg max-h-64 overflow-auto"
      >
        <li v-for="u in results" :key="u.id">
          <button type="button" class="w-full text-left px-3 py-2 text-sm hover:bg-gray-50" @click="pick(u)">
            <span class="font-medium text-gray-900">{{ u.firstName }} {{ u.lastName }}</span>
            <span class="block text-xs text-gray-500">{{ u.commerce?.name || u.email }}</span>
          </button>
        </li>
      </ul>
    </template>
  </div>
</template>

<script setup lang="ts">
// Selector de usuario para las pantallas de admin que pueden "ver como" un
// usuario concreto (Analytics, Reportes). Solo lectura: emite el elegido.
import { ref } from 'vue'

export interface PickedUser {
  id: string
  firstName: string
  lastName: string
  email: string
  commerce?: { name: string } | null
}

defineProps<{ modelValue: PickedUser | null }>()
const emit = defineEmits<{ (e: 'update:modelValue', value: PickedUser | null): void }>()

const { get } = useApi()
const search = ref('')
const results = ref<PickedUser[]>([])
let timer: ReturnType<typeof setTimeout>

function onSearch() {
  clearTimeout(timer)
  const q = search.value.trim()
  if (q.length < 2) { results.value = []; return }
  timer = setTimeout(async () => {
    try {
      const res = await get<{ data: PickedUser[] }>(`/users?search=${encodeURIComponent(q)}&limit=8`)
      results.value = res.data ?? []
    } catch {
      results.value = []
    }
  }, 300)
}

function pick(u: PickedUser) {
  search.value = ''
  results.value = []
  emit('update:modelValue', u)
}
</script>
