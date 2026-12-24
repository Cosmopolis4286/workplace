<template>
  <!-- Pestañas por sección. En móvil se desplazan en horizontal (la pestaña
       activa se centra sola) para no apilar 5 botones en 390 px. -->
  <div class="relative mb-6">
    <div
      ref="listRef"
      role="tablist"
      :aria-label="label"
      class="flex gap-1 overflow-x-auto rounded-2xl border border-gray-200 bg-white p-1.5 shadow-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      @keydown.right.prevent="move(1)"
      @keydown.left.prevent="move(-1)"
    >
      <button
        v-for="tab in tabs"
        :id="`tab-${tab.id}`"
        :key="tab.id"
        type="button"
        role="tab"
        :aria-selected="modelValue === tab.id"
        :tabindex="modelValue === tab.id ? 0 : -1"
        class="flex min-h-[44px] flex-shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-workplace-red"
        :class="modelValue === tab.id
          ? (tab.danger ? 'bg-red-600 text-white shadow-sm' : 'bg-workplace-red text-white shadow-sm')
          : (tab.danger ? 'text-red-600 hover:bg-red-50' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900')"
        @click="select(tab.id)"
      >
        <component :is="tab.icon" v-if="tab.icon" class="h-4 w-4 flex-shrink-0" aria-hidden="true" />
        {{ tab.label }}
        <span
          v-if="tab.badge"
          class="rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none"
          :class="modelValue === tab.id ? 'bg-white/25 text-white' : 'bg-amber-100 text-amber-800'"
        >{{ tab.badge }}</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, nextTick, type Component } from 'vue'

export interface SectionTab {
  id: string
  label: string
  icon?: Component
  /** Contador o aviso corto (ej. pasos pendientes). */
  badge?: string | number
  danger?: boolean
}

const props = defineProps<{
  modelValue: string
  tabs: SectionTab[]
  label?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [id: string] }>()

const listRef = ref<HTMLElement | null>(null)

function select(id: string) {
  if (id !== props.modelValue) emit('update:modelValue', id)
}

function move(step: number) {
  const index = props.tabs.findIndex(t => t.id === props.modelValue)
  const next = props.tabs[(index + step + props.tabs.length) % props.tabs.length]
  if (!next) return
  select(next.id)
  nextTick(() => document.getElementById(`tab-${next.id}`)?.focus())
}

// Centra la pestaña activa en la tira desplazable.
watch(() => props.modelValue, async () => {
  await nextTick()
  const el = document.getElementById(`tab-${props.modelValue}`)
  const list = listRef.value
  if (!el || !list) return
  list.scrollTo({ left: el.offsetLeft - (list.clientWidth - el.clientWidth) / 2, behavior: 'smooth' })
}, { flush: 'post' })
</script>
