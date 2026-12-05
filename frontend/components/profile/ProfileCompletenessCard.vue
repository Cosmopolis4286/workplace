<template>
  <div class="card-premium p-6">
    <div class="flex items-center justify-between gap-3">
      <h3 class="text-base font-bold text-gray-900">{{ result.complete ? 'Perfil completo' : 'Completa tu perfil' }}</h3>
      <span class="text-sm font-bold" :class="result.complete ? 'text-green-600' : 'text-workplace-red'">{{ result.percent }}%</span>
    </div>

    <div
      class="mt-3 h-2 overflow-hidden rounded-full bg-gray-100"
      role="progressbar"
      :aria-valuenow="result.percent"
      aria-valuemin="0"
      aria-valuemax="100"
      aria-label="Progreso del perfil"
    >
      <div
        class="h-full rounded-full transition-all duration-500"
        :class="result.complete ? 'bg-green-500' : 'bg-workplace-red'"
        :style="{ width: `${result.percent}%` }"
      />
    </div>

    <p v-if="result.complete" class="mt-3 flex items-center gap-2 text-sm text-green-700">
      <CheckCircleIcon class="h-5 w-5 flex-shrink-0" />
      Tu cuenta está lista para usar todo WorkPlace.
    </p>

    <ul v-else class="mt-4 space-y-1">
      <li v-for="step in result.steps" :key="step.key">
        <button
          v-if="!step.done"
          type="button"
          class="group flex w-full items-start gap-3 rounded-xl p-2 text-left transition-colors hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-workplace-red"
          @click="$emit('step', step.action)"
        >
          <span class="mt-0.5 h-5 w-5 flex-shrink-0 rounded-full border-2 border-gray-300 group-hover:border-workplace-red" aria-hidden="true" />
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-semibold text-gray-900">{{ step.label }}</span>
            <span class="block text-xs text-gray-500">{{ step.hint }}</span>
          </span>
          <span class="flex-shrink-0 text-xs font-semibold text-workplace-red">{{ step.actionLabel }}</span>
        </button>
        <div v-else class="flex items-center gap-3 p-2">
          <CheckCircleIcon class="h-5 w-5 flex-shrink-0 text-green-500" aria-hidden="true" />
          <span class="text-sm text-gray-500 line-through decoration-gray-300">{{ step.label }}</span>
          <span v-if="step.key === 'identity' && pendingReview" class="ml-auto text-xs text-amber-700">En revisión</span>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { CheckCircleIcon } from '@heroicons/vue/24/solid'
import { profileCompleteness, type CompletenessAction, type CompletenessInput } from '~/utils/profileCompleteness'

const props = defineProps<{ user: CompletenessInput }>()
defineEmits<{ step: [action: CompletenessAction] }>()

const result = computed(() => profileCompleteness(props.user))
const pendingReview = computed(() => props.user.kycStatus === 'PENDING')
</script>
