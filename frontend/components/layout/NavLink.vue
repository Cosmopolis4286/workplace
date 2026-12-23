<template>
  <NuxtLink
    :to="to"
    :class="wrapClass"
    :title="collapsed ? label : undefined"
    :aria-current="isActive ? 'page' : undefined"
    @click="$emit('click')"
  >
    <!-- Barra lateral de ítem activo: misma señal en claro y oscuro -->
    <span
      v-if="isActive"
      class="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-workplace-red"
      aria-hidden="true"
    />
    <slot name="icon" />
    <span v-if="!collapsed" class="text-sm font-medium truncate flex-1">{{ label }}</span>
    <span v-if="!collapsed && hint" class="flex-shrink-0 text-[10px] font-medium opacity-60 truncate max-w-[6rem]">{{ hint }}</span>
    <span
      v-if="unreadCount > 0 && collapsed"
      class="absolute top-0.5 right-0.5 min-w-[8px] h-2 w-2 rounded-full bg-workplace-red"
    />
    <span
      v-else-if="unreadCount > 0"
      class="flex-shrink-0 min-w-[18px] h-[18px] px-1 rounded-full bg-workplace-red text-white text-[10px] font-bold flex items-center justify-center"
    >{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
  </NuxtLink>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const props = withDefaults(defineProps<{
  to: string
  label: string
  dark?: boolean
  collapsed?: boolean
  unreadCount?: number
  /** Si se pasa, manda sobre la comparación exacta de ruta (ver findActiveTo). */
  active?: boolean
  /** Texto secundario a la derecha (p. ej. la sección del resultado de búsqueda). */
  hint?: string | null
}>(), {
  active: undefined,
  hint: null,
  dark: false,
  collapsed: false,
  unreadCount: 0,
})

defineEmits<{
  click: []
}>()

const route = useRoute()
const isActive = computed(() => props.active ?? route.path === props.to)

const wrapClass = computed(() => {
  const darkActive    = 'bg-workplace-red/15 text-workplace-red'
  const darkInactive  = 'text-gray-400 hover:bg-white/10 hover:text-white'
  const lightActive   = 'bg-red-50 text-workplace-red'
  const lightInactive = 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'

  const focusRing = 'outline-none focus-visible:ring-2 focus-visible:ring-workplace-red/50'

  const stateClass = isActive.value
    ? (props.dark ? darkActive   : lightActive)
    : (props.dark ? darkInactive : lightInactive)

  return props.collapsed
    ? `relative flex items-center justify-center w-10 h-10 mx-auto rounded-xl transition-colors duration-150 ${focusRing} ${stateClass}`
    : `relative flex items-center gap-3 w-full px-2.5 py-2 rounded-lg transition-colors duration-150 ${focusRing} ${stateClass}`
})
</script>
