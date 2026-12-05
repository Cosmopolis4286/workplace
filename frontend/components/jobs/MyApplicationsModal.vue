<template>
  <Teleport to="body">
    <div v-if="modelValue" class="fixed inset-0 z-[250] flex items-center justify-center p-4">
      <div class="absolute inset-0 bg-black/50 backdrop-blur-sm" @click="$emit('update:modelValue', false)" />
      <div class="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col">
        <div class="flex items-center justify-between p-5 border-b border-gray-100">
          <div>
            <h3 class="font-black text-gray-900 text-lg">Mis postulaciones</h3>
            <p class="text-xs text-gray-400">Cómo va cada empleo al que te postulaste.</p>
          </div>
          <button type="button" class="p-1.5 text-gray-400 hover:text-gray-600" aria-label="Cerrar" @click="$emit('update:modelValue', false)">
            <XMarkIcon class="h-5 w-5" />
          </button>
        </div>

        <div class="overflow-y-auto p-5 space-y-3">
          <p v-if="loading" class="text-sm text-gray-400">Cargando…</p>
          <p v-else-if="loadError" class="text-sm text-red-600">{{ loadError }}</p>
          <p v-else-if="myApplications.length === 0" class="text-sm text-gray-500 text-center py-8">
            Todavía no te has postulado a ningún empleo.
          </p>
          <div v-for="item in myApplications" :key="item.id" class="rounded-xl border border-gray-100 p-4">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <p class="text-sm font-bold text-gray-900 truncate">{{ item.job.title }}</p>
                <p class="text-xs text-gray-500">
                  {{ item.job.employer.firstName }} {{ item.job.employer.lastName }} · {{ formatDate(item.createdAt) }}
                </p>
              </div>
              <span class="px-2.5 py-1 rounded-full text-xs font-semibold flex-shrink-0" :class="APPLICATION_STATUS_CLASSES[item.status]">{{ APPLICATION_STATUS_LABELS[item.status] }}</span>
            </div>
            <p v-if="item.job.status !== 'ACTIVE'" class="text-[11px] text-gray-400 mt-2">Este empleo ya no está abierto.</p>
            <NuxtLink v-if="item.status === 'ACCEPTED' && item.job.employer.username" :to="`/p/${item.job.employer.username}`" class="inline-block mt-2 text-xs font-semibold text-emerald-600 hover:underline">
              Ver perfil del empleador
            </NuxtLink>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { XMarkIcon } from '@heroicons/vue/24/outline'
import { APPLICATION_STATUS_CLASSES, APPLICATION_STATUS_LABELS } from '~/composables/jobs/useJobApplications'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'

const props = defineProps<{ modelValue: boolean }>()
defineEmits<{ 'update:modelValue': [value: boolean] }>()

const { myApplications, fetchMyApplications } = useJobApplications()
const { formatDate } = useDateFormat()
const loading = ref(false)
const loadError = ref('')

watch(
  () => props.modelValue,
  async (open) => {
    if (!open) return
    loading.value = true
    loadError.value = ''
    try {
      await fetchMyApplications(true)
    } catch (e) {
      loadError.value = getApiErrorMessage(e, 'No se pudieron cargar tus postulaciones')
    } finally {
      loading.value = false
    }
  },
  { immediate: true },
)
</script>
