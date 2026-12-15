<template>
  <ul v-if="badges.length" class="flex flex-wrap items-center gap-1.5" aria-label="Señales de confianza">
    <li
      v-for="b in badges" :key="b.key" :title="b.hint"
      class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1"
      :class="b.key === 'identity' ? 'bg-blue-50 text-blue-700 ring-blue-200' : b.key === 'history' ? 'bg-green-50 text-green-700 ring-green-200' : 'bg-gray-50 text-gray-600 ring-gray-200'"
    >
      <span aria-hidden="true">{{ b.key === 'phone' ? '📞' : b.key === 'identity' ? '🪪' : '✓' }}</span>
      {{ b.label }}
    </li>
  </ul>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { trustBadges, type TrustSignals } from '~/utils/trust'

const props = defineProps<{ trust?: TrustSignals | null }>()
const badges = computed(() => trustBadges(props.trust))
</script>
