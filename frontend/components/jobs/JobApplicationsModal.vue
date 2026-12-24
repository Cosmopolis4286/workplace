<template>
  <Teleport to="body">
    <div v-if="modelValue && job" class="fixed inset-0 z-[250] flex items-center justify-center p-4">
      <div class="absolute inset-0 bg-black/50 backdrop-blur-sm" @click="$emit('update:modelValue', false)" />
      <div class="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col">
        <div class="flex items-center justify-between p-5 border-b border-gray-100">
          <div class="min-w-0">
            <h3 class="font-black text-gray-900 text-lg">Postulantes</h3>
            <p class="text-xs text-gray-400 truncate">{{ job.title }}</p>
          </div>
          <button type="button" class="p-1.5 text-gray-400 hover:text-gray-600" aria-label="Cerrar" @click="$emit('update:modelValue', false)">
            <XMarkIcon class="h-5 w-5" />
          </button>
        </div>

        <div class="overflow-y-auto p-5 space-y-3">
          <p v-if="loading" class="text-sm text-gray-400">Cargando…</p>
          <p v-else-if="loadError" class="text-sm text-red-600">
            {{ loadError }} <button type="button" class="underline" @click="load">Reintentar</button>
          </p>
          <p v-else-if="applicants.length === 0" class="text-sm text-gray-500 text-center py-8">Todavía nadie se ha postulado.</p>

          <p v-if="actionError" class="rounded-lg bg-red-50 border border-red-100 px-3 py-2 text-xs text-red-700">{{ actionError }}</p>

          <article v-for="a in applicants" :key="a.id" class="rounded-xl border border-gray-100 p-4 space-y-3">
            <div class="flex items-start justify-between gap-3">
              <div class="flex items-center gap-2.5 min-w-0">
                <div class="w-9 h-9 rounded-full overflow-hidden bg-emerald-100 flex-shrink-0">
                  <img loading="lazy" decoding="async" v-if="a.applicant.avatar" :src="avatarSrc(a.applicant.avatar)" :alt="a.applicant.firstName" class="w-full h-full object-cover">
                  <span v-else class="w-full h-full flex items-center justify-center text-xs font-bold text-emerald-600">
                    {{ a.applicant.firstName[0] }}{{ a.applicant.lastName[0] }}
                  </span>
                </div>
                <div class="min-w-0">
                  <p class="text-sm font-bold text-gray-900 truncate">{{ a.applicant.firstName }} {{ a.applicant.lastName }}</p>
                  <p class="text-xs text-gray-400">Se postuló {{ formatDate(a.createdAt) }}</p>
                </div>
              </div>
              <span class="px-2.5 py-1 rounded-full text-xs font-semibold flex-shrink-0" :class="APPLICATION_STATUS_CLASSES[a.status]">{{ APPLICATION_STATUS_LABELS[a.status] }}</span>
            </div>

            <p v-if="a.coverLetter" class="text-sm text-gray-700 whitespace-pre-wrap rounded-lg bg-gray-50 p-3">{{ a.coverLetter }}</p>

            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600">
              <a v-if="a.phone" :href="`tel:${a.phone}`" class="font-medium text-emerald-700 hover:underline">{{ a.phone }}</a>
              <a v-if="a.email" :href="`mailto:${a.email}`" class="font-medium text-emerald-700 hover:underline">{{ a.email }}</a>
              <NuxtLink v-if="a.applicant.username" :to="`/p/${a.applicant.username}`" class="font-medium text-gray-500 hover:underline">Ver perfil</NuxtLink>
            </div>

            <div class="flex flex-wrap gap-1.5 pt-1 border-t border-gray-100">
              <button
                v-for="opt in STATUS_ACTIONS"
                :key="opt.status"
                type="button"
                class="text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors disabled:opacity-50"
                :class="a.status === opt.status ? opt.active : 'border-gray-200 text-gray-600 hover:bg-gray-50'"
                :disabled="updatingId === a.id || a.status === opt.status"
                @click="change(a, opt.status)"
              >
                {{ opt.label }}
              </button>
            </div>
          </article>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { XMarkIcon } from '@heroicons/vue/24/outline'
import {
  APPLICATION_STATUS_CLASSES,
  APPLICATION_STATUS_LABELS,
  type JobApplicant,
  type JobApplicationStatus,
} from '~/composables/jobs/useJobApplications'
import type { JobWithApplicationCount } from '~/composables/jobs/useJobs'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'

const props = defineProps<{ modelValue: boolean; job: Pick<JobWithApplicationCount, 'id' | 'title'> | null }>()
defineEmits<{ 'update:modelValue': [value: boolean] }>()

const STATUS_ACTIONS: Array<{ status: JobApplicationStatus; label: string; active: string }> = [
  { status: 'SEEN', label: 'Vista', active: 'border-blue-200 bg-blue-50 text-blue-700' },
  { status: 'IN_PROGRESS', label: 'En proceso', active: 'border-amber-200 bg-amber-50 text-amber-700' },
  { status: 'ACCEPTED', label: 'Aceptar', active: 'border-green-200 bg-green-50 text-green-700' },
  { status: 'REJECTED', label: 'Descartar', active: 'border-red-200 bg-red-50 text-red-700' },
]

const { fetchJobApplicants, setApplicantStatus } = useJobApplications()
const { formatDate } = useDateFormat()
const { getAssetUrl } = useAssetUrl()

const applicants = ref<JobApplicant[]>([])
const loading = ref(false)
const loadError = ref('')
const actionError = ref('')
const updatingId = ref('')

function avatarSrc(avatar: string) { return getAssetUrl(avatar, { width: 160 }) ?? '' }

async function load() {
  if (!props.job) return
  loading.value = true
  loadError.value = ''
  actionError.value = ''
  try {
    applicants.value = await fetchJobApplicants(props.job.id)
  } catch (e) {
    loadError.value = getApiErrorMessage(e, 'No se pudieron cargar los postulantes')
  } finally {
    loading.value = false
  }
}

// Aceptar o descartar le avisa al candidato; el estado se toma de la
// respuesta del servidor, no se supone.
async function change(applicant: JobApplicant, status: JobApplicationStatus) {
  updatingId.value = applicant.id
  actionError.value = ''
  try {
    const result = await setApplicantStatus(applicant.id, status)
    applicant.status = result.status
  } catch (e) {
    actionError.value = getApiErrorMessage(e, 'No se pudo cambiar el estado')
  } finally {
    updatingId.value = ''
  }
}

watch(
  () => [props.modelValue, props.job?.id] as const,
  ([open]) => {
    if (open) load()
  },
  { immediate: true },
)
</script>
