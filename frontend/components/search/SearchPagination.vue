<template>
  <div v-if="effectiveTotalPages > 1" class="flex flex-col items-center mt-8">
  <div class="flex items-center justify-center gap-1.5">
    <button
      class="w-9 h-9 flex items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 transition-all disabled:opacity-30 disabled:cursor-not-allowed"
      :class="accentHoverClass"
      :disabled="currentPage <= 1" @click="$emit('change-page', currentPage - 1)">
      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"/></svg>
    </button>
    <template v-for="page in visiblePages" :key="String(page)">
      <span v-if="page === '...'" class="w-9 h-9 flex items-center justify-center text-xs text-gray-400">…</span>
      <button v-else class="w-9 h-9 flex items-center justify-center rounded-xl text-sm font-bold transition-all"
        :class="page === currentPage ? accentActiveClass : `border border-gray-200 bg-white text-gray-600 ${accentHoverClass}`"
        @click="$emit('change-page', page as number)">{{ page }}</button>
    </template>
    <button
      class="w-9 h-9 flex items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 transition-all disabled:opacity-30 disabled:cursor-not-allowed"
      :class="accentHoverClass"
      :disabled="currentPage >= effectiveTotalPages" @click="$emit('change-page', currentPage + 1)">
      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/></svg>
    </button>
  </div>
  <NuxtLink v-if="guestCapped" :to="`/login?redirect=${encodeURIComponent(route.fullPath)}`" @click="trackSearchGate('CLICKED')"
    class="mt-3 text-sm font-semibold text-gray-600 hover:text-gray-900 underline underline-offset-2">
    Inicia sesión para ver más resultados
  </NuxtLink>
  </div>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'

type Accent = 'red' | 'blue' | 'emerald'
type PageEntry = number | '...'

const props = withDefaults(defineProps<{
  currentPage: number
  totalPages: number
  accent?: Accent
}>(), {
  accent: 'red',
})

defineEmits<{
  'change-page': [page: number]
}>()

// Sin sesión solo se recorren las primeras páginas (el servidor lo exige también).
const GUEST_MAX_PAGE = 5
const { user } = useAuth()
const route = useRoute()
const guestCapped = computed(() => !user.value && props.totalPages > GUEST_MAX_PAGE)

// Medición anónima del tope: solo cuenta cuántos visitantes llegan a la última
// página permitida y cuántos tocan «Inicia sesión». Una vez por sesión de navegador.
function trackSearchGate(kind: 'SHOWN' | 'CLICKED') {
  if (!import.meta.client) return
  try {
    const key = `search-gate-${kind}`
    if (kind === 'SHOWN' && sessionStorage.getItem(key)) return
    if (kind === 'SHOWN') sessionStorage.setItem(key, '1')
    useApi().post('/public/search-gate', { kind }).catch(() => {})
  } catch {
    // La medición nunca debe afectar a la búsqueda.
  }
}
watch(
  () => [guestCapped.value, props.currentPage] as const,
  ([capped, page]) => {
    if (capped && page >= GUEST_MAX_PAGE) trackSearchGate('SHOWN')
  },
  { immediate: true },
)

const effectiveTotalPages = computed(() =>
  user.value ? props.totalPages : Math.min(props.totalPages, GUEST_MAX_PAGE),
)

const visiblePages = computed<PageEntry[]>(() => {
  const cur = props.currentPage
  const max = effectiveTotalPages.value
  if (max <= 7) return Array.from({ length: max }, (_, i) => i + 1)
  const pages: PageEntry[] = [1]
  if (cur > 3) pages.push('...')
  for (let i = Math.max(2, cur - 1); i <= Math.min(max - 1, cur + 1); i++) pages.push(i)
  if (cur < max - 2) pages.push('...')
  pages.push(max)
  return pages
})

const accentHoverClass = computed<string>(() => ({
  red: 'hover:bg-red-50 hover:text-red-600 hover:border-red-200',
  blue: 'hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200',
  emerald: 'hover:bg-emerald-50 hover:text-emerald-600 hover:border-emerald-200',
} satisfies Record<Accent, string>)[props.accent])

const accentActiveClass = computed<string>(() => ({
  red: 'bg-red-600 text-white shadow-sm',
  blue: 'bg-blue-600 text-white shadow-sm',
  emerald: 'bg-emerald-600 text-white shadow-sm',
} satisfies Record<Accent, string>)[props.accent])
</script>
