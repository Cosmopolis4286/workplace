<template>
  <div class="flex flex-col h-full" :class="dark ? 'text-gray-300' : 'text-gray-700'">

    <!-- ── Quick access (solo expandido) ───────────────────────────────── -->
    <QuickAccessGrid
      v-if="hasQuickAccess && !collapsed"
      :items="quickAccessItems"
      :dark="dark"
      @navigate="$emit('navigate')"
    />

    <!-- ── Nav ─────────────────────────────────────────────────────────── -->
    <nav class="flex-1 min-h-0 overflow-y-auto overflow-x-hidden py-2" :class="collapsed ? 'px-1.5' : 'px-2'" aria-label="Menú principal">

      <!-- Buscar en el menú (Ctrl/⌘+K) -->
      <div v-if="!collapsed" class="px-1 pb-2">
        <label class="relative block">
          <span class="sr-only">Buscar en el menú</span>
          <MagnifyingGlassIcon class="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2" :class="dark ? 'text-gray-500' : 'text-gray-400'" />
          <input
            ref="searchInput"
            v-model="menuQuery"
            type="search"
            autocomplete="off"
            placeholder="Buscar en el menú…"
            class="w-full rounded-lg border py-1.5 pl-8 pr-12 text-sm outline-none transition-colors focus:ring-2 focus:ring-workplace-red/40"
            :class="dark ? 'border-white/10 bg-white/5 text-white placeholder-gray-500' : 'border-gray-200 bg-gray-50 text-gray-900 placeholder-gray-400'"
            @focus="setSearchFocused(true)"
            @blur="setSearchFocused(false)"
            @keydown.enter.prevent="openFirstHit"
            @keydown.esc.prevent="clearSearch"
          />
          <kbd
            v-if="!menuQuery"
            class="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border px-1 text-[10px] font-semibold lg:block"
            :class="dark ? 'border-white/10 text-gray-500' : 'border-gray-200 text-gray-400'"
          >{{ shortcutLabel }}</kbd>
        </label>
      </div>
      <button
        v-else
        type="button"
        class="relative mx-auto mb-1 flex h-10 w-10 items-center justify-center rounded-xl transition-colors"
        :class="dark ? 'text-gray-400 hover:bg-white/10 hover:text-white' : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'"
        title="Buscar en el menú"
        aria-label="Buscar en el menú"
        @click="openSearch"
      >
        <MagnifyingGlassIcon class="h-5 w-5" />
      </button>

      <!-- Resultados de la búsqueda (reemplazan el árbol mientras se escribe) -->
      <div v-if="isSearching && !collapsed">
        <p v-if="!searchHits.length" class="px-3 py-6 text-center text-sm" :class="dark ? 'text-gray-500' : 'text-gray-400'">
          Nada en el menú con «{{ menuQuery.trim() }}»
        </p>
        <template v-else>
          <p class="mx-1 mb-1 px-1.5 text-[10px] font-bold uppercase tracking-widest" :class="dark ? 'text-gray-500' : 'text-gray-400'">
            {{ searchHits.length }} {{ searchHits.length === 1 ? 'resultado' : 'resultados' }}
          </p>
          <NavLink
            v-for="hit in searchHits"
            :key="hit.item.id"
            :to="hit.item.to"
            :label="hit.item.label"
            :hint="hit.sectionLabel"
            :dark="dark"
            :collapsed="false"
            :active="hit.item.to === activeTo"
            @click="onSearchNavigate"
          >
            <template #icon><component :is="NAV_ICONS[hit.item.icon]" class="h-5 w-5" /></template>
          </NavLink>
        </template>
      </div>

      <template v-else>
      <!-- Búsqueda -->
      <NavLink to="/search" label="Búsqueda" :dark="dark" :collapsed="collapsed" @click="$emit('navigate')">
        <template #icon>
          <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
          </svg>
        </template>
      </NavLink>

      <!-- Top-level items -->
      <template v-for="item in topSection?.items ?? []" :key="item.id">
        <NavLink
          :to="item.to"
          :label="item.label"
          :dark="dark"
          :collapsed="collapsed"
          :unread-count="item.to === '/service-requests' ? unreadServiceRequestsCount : 0"
          :active="item.to === activeTo"
          @click="$emit('navigate')"
        >
          <template #icon><component :is="NAV_ICONS[item.icon]" class="h-5 w-5" /></template>
        </NavLink>
      </template>

      <!-- Separa lo fijo (Búsqueda/Dashboard/IA) de las secciones colapsables -->
      <div v-if="!collapsed && groupSections.length > 0" class="my-2 mx-1.5 h-px" :class="dark ? 'bg-white/10' : 'bg-gray-100'" />

      <!-- Grouped sections (Mi Catálogo, Mi Actividad, Ventas & Analytics, Operaciones, Empresa) -->
      <template v-for="group in groupSections" :key="group.id">
        <SidebarNavSection
          :section-id="group.id"
          :label="group.label"
          :icon="group.icon"
          :items="group.items"
          :dark="dark"
          :collapsed="collapsed"
          :active-to="activeTo"
          :force-open="sectionHasActiveRoute(group)"
          :unread-service-requests-count="unreadServiceRequestsCount"
          @navigate="$emit('navigate')"
        />
      </template>

      <!-- Administración: 4 sub-secciones (personas/catálogo/dinero/sistema),
           el backend ya omite cada una si no tiene items visibles -->
      <template v-for="(admin, index) in adminSections" :key="admin.id">
        <!-- Título común de las 4 secciones: "Administración" -->
        <div
          v-if="!collapsed && admin.group && admin.group !== adminSections[index - 1]?.group"
          class="mx-1 mt-4 mb-0.5 flex items-center gap-2 px-1.5"
        >
          <span class="text-[11px] font-extrabold uppercase tracking-widest text-workplace-red">{{ admin.group }}</span>
          <span class="h-px flex-1" :class="dark ? 'bg-white/10' : 'bg-gray-200'" />
        </div>
        <SidebarNavSection
          :section-id="admin.id"
          :label="admin.label"
          :icon="admin.icon"
          :items="admin.items"
          :dark="dark"
          :collapsed="collapsed"
          :active-to="activeTo"
          :force-open="sectionHasActiveRoute(admin)"
          :unread-service-requests-count="unreadServiceRequestsCount"
          @navigate="$emit('navigate')"
        />
      </template>

      <!-- ── Mi Cuenta ───────────────────────────────────────────────────── -->
      <SidebarNavSection
        v-if="miCuentaSection"
        section-id="my-account"
        :label="miCuentaSection.label"
        :icon="miCuentaSection.icon"
        :items="miCuentaSection.items"
        :dark="dark"
        :collapsed="collapsed"
        :active-to="activeTo"
        :force-open="true"
        :unread-service-requests-count="unreadServiceRequestsCount"
        @navigate="$emit('navigate')"
      />

      <!-- ── Negocio: solo si hay algo que mostrar para este rol ───────────── -->
      <SidebarNavSection
        v-if="negocioSection"
        section-id="business"
        :label="negocioSection.label"
        :icon="negocioSection.icon"
        :items="negocioSection.items"
        :dark="dark"
        :collapsed="collapsed"
        :active-to="activeTo"
        :force-open="sectionHasActiveRoute(negocioSection)"
        :unread-service-requests-count="unreadServiceRequestsCount"
        @navigate="$emit('navigate')"
      />
      </template>

    </nav>

    <!-- ── Footer / user ───────────────────────────────────────────────── -->
    <SidebarUserFooter
      :user="user"
      :dark="dark"
      :collapsed="collapsed"
      :can-view-services="can('services:view')"
      @navigate="$emit('navigate')"
      @logout="handleLogout"
    />

  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { MagnifyingGlassIcon } from '@heroicons/vue/24/outline'
import { useRoute } from 'vue-router'
import { MAX_QUICK_ACCESS, type QuickAccessCandidate } from '~/composables/dashboard/useQuickAccess'
import { NAV_ICONS } from '~/config/sidebarNavIcons'
import { findActiveTo, searchNavItems } from '~/utils/sidebarNav'
import { useSidebarSearch } from '~/composables/ui/useSidebarSearch'
import NavLink from '~/components/layout/NavLink.vue'
import QuickAccessGrid from '~/components/layout/QuickAccessGrid.vue'
import SidebarNavSection from '~/components/layout/SidebarNavSection.vue'
import SidebarUserFooter from '~/components/layout/SidebarUserFooter.vue'

const route = useRoute()
const { user, logout } = useAuth()
const { can, initialized: permissionsInitialized, fetchPermissions } = usePermissions()
const { loadModules } = useModules()
const {
  loaded: navigationLoaded, loadNavigation, sections,
  topSection, adminSections, miCuentaSection, negocioSection, groupSections,
} = useNavigation()
const { focusTick, setFocused: setSearchFocused } = useSidebarSearch()
const { savedIds: savedQuickAccessIds, availableFor: availableQuickAccess } = useQuickAccess()
const { unreadCount: unreadServiceRequestsCount, refresh: refreshUnreadBadge } = useServiceRequestsUnreadBadge()
const { notifications } = useNotifications()

onMounted(() => {
  loadModules()
  loadNavigation()
  if (!permissionsInitialized.value) fetchPermissions()
  refreshUnreadBadge()
})

// Reutiliza el WebSocket ya activo de useNotifications (mismo patrón que el
// banner de /service-requests) en vez de un intervalo de polling nuevo.
watch(notifications, () => { refreshUnreadBadge() })

const role = computed(() => user.value?.role ?? 'NORMAL')

// Auto-expande la sección que contiene la ruta activa, aunque el usuario la
// haya colapsado antes — evita que navegar a un ítem lo deje "escondido".
function sectionHasActiveRoute(section: { items: { to: string }[] }): boolean {
  return !!activeTo.value && section.items.some((item) => item.to === activeTo.value)
}

// Ítem activo de TODO el menú: el de ruta más específica (así /users/123
// enciende "Usuarios" y nunca se prenden dos a la vez). El buscador de
// Búsqueda (/search) no es un ítem del árbol y se compara aparte.
const allItems = computed(() => sections.value.flatMap((s) => s.items))
const activeTo = computed(() => findActiveTo(route.path, allItems.value))

// ─── Buscar en el menú ─────────────────────────────────────────────────────
const menuQuery = ref('')
const searchInput = ref<HTMLInputElement | null>(null)
const isSearching = computed(() => menuQuery.value.trim().length > 0)
const searchHits = computed(() => searchNavItems(sections.value, menuQuery.value))
const shortcutLabel = computed(() =>
  typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform ?? '') ? '⌘K' : 'Ctrl K',
)

function clearSearch() {
  menuQuery.value = ''
  searchInput.value?.blur()
}
function onSearchNavigate() {
  menuQuery.value = ''
  emit('navigate')
}
function openFirstHit() {
  const first = searchHits.value[0]
  if (!first) return
  onSearchNavigate()
  navigateTo(first.item.to)
}
function openSearch() {
  // Rail contraído: se pide abrirlo y luego se enfoca (ver AppSidebar).
  useSidebarSearch().requestFocus()
}
// Ctrl/⌘+K (desde AppSidebar) pide el foco; con el rail recién abierto el
// input aparece en el siguiente tick.
watch(focusTick, () => nextTick(() => searchInput.value?.focus()))
onBeforeUnmount(() => setSearchFocused(false))

// El árbol de navegación ya viene filtrado por el backend (permisos, rol,
// módulos, categoría) — el frontend solo espera a que cargue y pinta.
const navReady = computed(() => navigationLoaded.value)

async function handleLogout() {
  try {
    await logout()
  } finally {
    await navigateTo('/login')
  }
}

const props = withDefaults(
  defineProps<{ collapsed?: boolean; dark?: boolean }>(),
  { collapsed: false, dark: false }
)
const emit = defineEmits(['navigate'])

// ─── Nav data: el árbol completo (topSection, groupSections, adminSections,
// miCuentaSection, negocioSection) viene de useNavigation() — ver arriba.

// El catálogo de candidatos, MAX_QUICK_ACCESS y su propio chequeo de
// visibilidad (canSee interno) viven en useQuickAccess.ts, compartido con la
// página de configuración (perfil.vue) — no se le pasa una función canSee
// propia de este componente, usa su default interno.
const quickAccessItems = computed(() => {
  const available = availableQuickAccess(role.value)
  const savedIds = savedQuickAccessIds.value
  if (savedIds.length > 0) {
    const byId = new Map(available.map(i => [i.id, i]))
    const chosen = savedIds.map(id => byId.get(id)).filter((i): i is QuickAccessCandidate => !!i)
    if (chosen.length > 0) return chosen.slice(0, MAX_QUICK_ACCESS)
  }
  return available.slice(0, MAX_QUICK_ACCESS)
})
const hasQuickAccess = computed(() => quickAccessItems.value.length > 0)

// ─── Auto-open dropdowns on route change ─────────────────────────────────────
watch(() => route.path, () => {
  nextTick(() => {
    const activeEl = document.querySelector('nav a[aria-current="page"]')
    if (activeEl) activeEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
}, { immediate: true })
</script>

<style scoped>
/* Nav scrollbar */
nav::-webkit-scrollbar       { width: 3px; }
nav::-webkit-scrollbar-track { background: transparent; }
nav::-webkit-scrollbar-thumb { background: rgba(156,163,175,0.25); border-radius: 9999px; }
nav::-webkit-scrollbar-thumb:hover { background: rgba(156,163,175,0.45); }
</style>
