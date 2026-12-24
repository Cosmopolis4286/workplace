<template>
  <nav
    v-if="visible"
    class="fixed inset-x-0 bottom-0 z-30 border-t backdrop-blur lg:hidden"
    :class="isDark ? 'border-white/10 bg-gray-950/95' : 'border-gray-200 bg-white/95'"
    style="padding-bottom: env(safe-area-inset-bottom)"
    aria-label="Navegación rápida"
    data-testid="bottom-nav"
  >
    <ul class="mx-auto flex max-w-xl items-stretch justify-around">
      <li v-for="item in items" :key="item.id" class="flex-1">
        <button
          v-if="item.to === null"
          type="button"
          class="bn-tab"
          :class="isDark ? 'text-gray-400' : 'text-gray-500'"
          :aria-expanded="menuOpen"
          @click="onMenu"
        >
          <component :is="ICONS[item.icon]" class="h-6 w-6" aria-hidden="true" />
          <span class="bn-label">{{ item.label }}</span>
        </button>
        <NuxtLink
          v-else
          :to="item.to"
          class="bn-tab"
          :class="item.id === activeId ? 'text-workplace-red' : isDark ? 'text-gray-400' : 'text-gray-500'"
          :aria-current="item.id === activeId ? 'page' : undefined"
          @click="haptic('tap')"
        >
          <component :is="ICONS[item.icon]" class="h-6 w-6" aria-hidden="true" />
          <span class="bn-label" :class="item.id === activeId ? 'font-bold' : 'font-medium'">{{ item.label }}</span>
        </NuxtLink>
      </li>
    </ul>
  </nav>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  Bars3Icon,
  HomeIcon,
  MagnifyingGlassIcon,
  ShoppingBagIcon,
  UserCircleIcon,
} from '@heroicons/vue/24/outline'
import { useNavigation } from '~/composables/core/useNavigation'
import { haptic } from '~/utils/haptics'
import { activeBottomNavId, bottomNavHiddenOn, buildBottomNav, type BottomNavIcon } from '~/utils/bottomNav'

// Barra fija inferior solo en pantallas chicas (<lg): los destinos que más se
// usan al alcance del pulgar; «Más» abre el menú completo.
defineProps<{ menuOpen?: boolean }>()
const emit = defineEmits<{ 'open-menu': [] }>()
function onMenu() {
  haptic('tap')
  emit('open-menu')
}

const ICONS: Record<BottomNavIcon, unknown> = {
  home: HomeIcon,
  search: MagnifyingGlassIcon,
  orders: ShoppingBagIcon,
  profile: UserCircleIcon,
  menu: Bars3Icon,
}

const route = useRoute()
const { user } = useAuth()
const { isDark } = useColorMode()
const { sections } = useNavigation()

const items = computed(() =>
  buildBottomNav(user.value?.role ?? 'NORMAL', sections.value.flatMap((s) => s.items.map((i) => i.to))),
)
const activeId = computed(() => activeBottomNavId(route.path, items.value))

// Con el teclado abierto la barra taparía el campo y robaría pantalla: se
// esconde mientras haya un campo de texto enfocado.
const typing = ref(false)
const TEXT_FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea, select, [contenteditable=true]'
const onFocusIn = (e: FocusEvent) => { typing.value = !!(e.target as Element | null)?.matches?.(TEXT_FIELD) }
const onFocusOut = () => { typing.value = false }
onMounted(() => {
  document.addEventListener('focusin', onFocusIn)
  document.addEventListener('focusout', onFocusOut)
})
onBeforeUnmount(() => {
  document.removeEventListener('focusin', onFocusIn)
  document.removeEventListener('focusout', onFocusOut)
})

const visible = computed(() => !typing.value && !bottomNavHiddenOn(route.path))
</script>

<style scoped>
.bn-tab {
  display: flex;
  width: 100%;
  min-height: 3.5rem; /* ≥ 44 px táctiles */
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.125rem;
  transition: color 0.15s;
}
.bn-label {
  font-size: 0.6875rem;
  line-height: 1;
}
</style>
