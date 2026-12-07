<template>
  <div v-if="others.length" class="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
    <p class="text-sm font-semibold text-amber-900">
      No hay resultados para «{{ term }}» aquí, pero sí en otras secciones:
    </p>
    <div class="mt-2 flex flex-wrap gap-2">
      <button
        v-for="o in others"
        :key="o.tab"
        class="px-3 py-1.5 text-xs font-bold rounded-full bg-white border border-amber-300 text-amber-800 hover:bg-amber-100 transition-colors"
        @click="$emit('go', o.tab)"
      >
        {{ o.total }} en {{ o.label }} →
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { CrossTabCounts } from '~/composables/search/useCrossTabCounts'

const props = defineProps<{
  term: string
  activeTab: string
  counts: CrossTabCounts
  tabLabels: Record<string, string>
}>()

defineEmits<{ go: [tab: string] }>()

const others = computed(() =>
  (Object.entries(props.counts) as [string, number][])
    .filter(([tab, total]) => tab !== props.activeTab && total > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([tab, total]) => ({ tab, total, label: props.tabLabels[tab] ?? tab })),
)
</script>
