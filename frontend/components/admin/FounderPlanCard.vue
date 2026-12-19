<template>
  <div class="card">
    <div class="px-5 py-3.5 border-b border-gray-100">
      <h3 class="text-sm font-bold text-gray-900">Plan fundador</h3>
      <p class="text-xs text-gray-400 mt-0.5">
        0 % de comisión durante 90 días para los primeros negocios · {{ slotsLeft }} de {{ limit }} cupos libres
      </p>
    </div>

    <div class="p-5 space-y-3">
      <div class="relative">
        <input
          v-model="search"
          type="text"
          placeholder="Buscar dueño por nombre o correo…"
          class="w-full text-sm border border-gray-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-red-200"
          @input="onSearch"
        >
        <ul v-if="results.length" class="absolute z-10 mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-lg max-h-56 overflow-auto">
          <li v-for="u in results" :key="u.id">
            <button type="button" class="w-full text-left px-3 py-2 text-sm hover:bg-gray-50" @click="select(u)">
              {{ u.firstName }} {{ u.lastName }} <span class="text-gray-400">({{ u.email }})</span>
            </button>
          </li>
        </ul>
      </div>

      <div v-if="selected" class="flex items-center justify-between gap-3 rounded-xl bg-gray-50 px-3 py-2">
        <p class="text-sm text-gray-700 truncate">{{ selected.firstName }} {{ selected.lastName }}</p>
        <button class="btn-primary text-xs py-1.5 px-3" :disabled="granting || slotsLeft === 0" @click="grant">
          {{ granting ? 'Otorgando…' : 'Otorgar plan fundador' }}
        </button>
      </div>
      <p v-if="error" class="text-xs text-red-600">{{ error }}</p>

      <p v-if="!founders.length" class="text-sm text-gray-400">Todavía no hay fundadores.</p>
      <ul v-else class="divide-y divide-gray-100">
        <li v-for="f in founders" :key="f.id" class="py-2.5 flex items-center justify-between gap-3">
          <p class="text-sm text-gray-900 truncate">
            {{ f.user?.firstName }} {{ f.user?.lastName }}
            <span class="text-xs text-gray-400">{{ f.user?.email }}</span>
          </p>
          <span class="text-xs font-semibold flex-shrink-0" :class="isActive(f) ? 'text-green-700' : 'text-gray-400'">
            {{ isActive(f) ? `vence ${formatDate(f.expiresAt)}` : 'vencido' }}
          </span>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { usePlatformFees, type PlatformFeeOverride, type UserSearchResult } from '~/composables/wallets/usePlatformFees'
import { founderSlotsLeft } from '~/utils/founderPlan'

const { fetchFounders, grantFounder, searchUsers } = usePlatformFees()
const toast = useToast()

const founders = ref<PlatformFeeOverride[]>([])
const limit = ref(50)
const used = ref(0)
const search = ref('')
const results = ref<UserSearchResult[]>([])
const selected = ref<UserSearchResult | null>(null)
const granting = ref(false)
const error = ref('')

const slotsLeft = computed(() => founderSlotsLeft(limit.value, used.value))
const isActive = (f: PlatformFeeOverride) => !!f.expiresAt && new Date(f.expiresAt).getTime() > Date.now()
const formatDate = (iso?: string | null) => (iso ? new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso)) : '')

async function load() {
  const res = await fetchFounders()
  founders.value = res.founders
  limit.value = res.limit
  used.value = res.used
}

let timer: ReturnType<typeof setTimeout>
function onSearch() {
  clearTimeout(timer)
  selected.value = null
  if (!search.value.trim()) {
    results.value = []
    return
  }
  timer = setTimeout(async () => {
    try {
      results.value = await searchUsers(search.value)
    } catch {
      results.value = []
    }
  }, 350)
}

function select(u: UserSearchResult) {
  selected.value = u
  results.value = []
  search.value = `${u.firstName} ${u.lastName}`
}

async function grant() {
  if (!selected.value) return
  granting.value = true
  error.value = ''
  try {
    await grantFounder(selected.value.id)
    toast.success('Plan fundador otorgado')
    selected.value = null
    search.value = ''
    await load()
  } catch (e: unknown) {
    error.value = getApiErrorMessage(e, 'No se pudo otorgar el plan')
  } finally {
    granting.value = false
  }
}

onMounted(() => load().catch(() => { error.value = 'No se pudo cargar el plan fundador' }))
</script>
