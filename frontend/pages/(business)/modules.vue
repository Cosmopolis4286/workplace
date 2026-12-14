<template>
  <div>
    <PageHeader
      title="Módulos"
      description="Elige qué secciones usas. Solo puedes elegir entre los módulos que incluye tu plan y tu rubro."
      :icon="Squares2X2Icon"
    />

    <!-- Loading skeleton -->
    <div v-if="loading" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      <div v-for="i in 6" :key="i" class="card-premium p-5 animate-pulse">
        <div class="h-5 bg-gray-200 rounded w-2/3 mb-2" />
        <div class="h-3 bg-gray-100 rounded w-full" />
      </div>
    </div>

    <template v-else>
      <!-- Error banner -->
      <div
        v-if="error"
        class="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl flex items-center gap-3 text-red-700"
      >
        <ExclamationTriangleIcon class="h-5 w-5 flex-shrink-0" />
        <span class="text-sm font-medium">{{ error }}</span>
        <button class="ml-auto text-red-400 hover:text-red-600" @click="error = null">
          <XMarkIcon class="h-4 w-4" />
        </button>
      </div>

      <!-- Success banner -->
      <Transition name="fade">
        <div
          v-if="successMsg"
          class="mb-6 p-4 bg-green-50 border border-green-200 rounded-xl flex items-center gap-3 text-green-700"
        >
          <CheckCircleIcon class="h-5 w-5 flex-shrink-0" />
          <span class="text-sm font-medium">{{ successMsg }}</span>
        </div>
      </Transition>

      <div class="card-premium p-6">
        <div class="flex items-center justify-between mb-6">
          <div class="flex items-center">
            <div class="p-3 bg-gradient-to-br from-indigo-500 to-indigo-600 rounded-xl shadow-lg mr-3">
              <Squares2X2Icon class="h-6 w-6 text-white" />
            </div>
            <div>
              <h3 class="text-xl font-bold text-gray-900">Módulos disponibles en tu plan</h3>
              <p class="text-sm text-gray-500">
                {{ activeCount }} activo{{ activeCount !== 1 ? 's' : '' }} de {{ availableModules.length }} incluido{{ availableModules.length !== 1 ? 's' : '' }}
              </p>
            </div>
          </div>
          <NuxtLink to="/my-plan" class="text-sm font-semibold text-workplace-red hover:underline whitespace-nowrap">
            Ver mi plan
          </NuxtLink>
        </div>

        <div v-if="availableModules.length === 0" class="text-center py-10 text-gray-400">
          <Squares2X2Icon class="w-10 h-10 mx-auto mb-2 opacity-40" />
          <p class="text-sm">Tu plan no incluye módulos configurables todavía.</p>
        </div>

        <div v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label
            v-for="m in availableModules"
            :key="m"
            class="flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-colors"
            :class="isEnabled(m) ? 'border-gray-200 hover:border-gray-300 bg-white' : 'border-gray-200 bg-gray-50'"
          >
            <button
              type="button"
              role="switch"
              :aria-checked="isEnabled(m)"
              :aria-label="MODULE_LABELS[m] ?? m"
              :disabled="saving !== null"
              class="relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-300 flex-shrink-0 mt-0.5"
              :class="[isEnabled(m) ? 'bg-workplace-red' : 'bg-gray-300', saving !== null ? 'opacity-60 cursor-wait' : '']"
              @click="toggle(m)"
            >
              <span
                class="inline-block h-4 w-4 transform rounded-full bg-white transition-transform duration-300"
                :class="isEnabled(m) ? 'translate-x-6' : 'translate-x-1'"
              />
            </button>
            <div>
              <div class="font-semibold text-gray-900 text-sm">{{ MODULE_LABELS[m] ?? m }}</div>
              <div class="text-xs text-gray-400">{{ isEnabled(m) ? 'Activo' : 'Desactivado: no aparece en tu menú' }}</div>
            </div>
          </label>
        </div>

        <p class="mt-5 text-xs text-gray-400 text-center">
          Desactivar un módulo lo retira de tu menú y de tus pantallas hasta que lo vuelvas a activar; no cambia tu plan ni borra tus datos.
        </p>
      </div>

      <!-- Lo que la cuenta no tiene: por qué y cómo pedirlo (solo un administrador puede activarlo) -->
      <div v-if="locked.length" id="no-incluidos" class="card-premium mt-6 p-6">
        <h3 class="text-xl font-bold text-gray-900">No incluidos en tu cuenta</h3>
        <p class="mt-1 text-sm text-gray-500">
          Estos módulos no los puedes encender tú: dependen de tu plan o de tu rubro. Si los necesitas, pídelos y un administrador lo revisará.
        </p>
        <ul class="mt-4 divide-y divide-gray-100">
          <li
            v-for="m in sortedLocked"
            :key="m.module"
            :data-module="m.module"
            class="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
            :class="focusModule === m.module ? 'rounded-xl bg-amber-50 px-3 ring-1 ring-amber-200' : ''"
          >
            <div class="min-w-0">
              <div class="font-semibold text-gray-900 text-sm">{{ MODULE_LABELS[m.module] ?? m.module }}</div>
              <div class="text-xs font-medium text-gray-600">{{ lockReasonText(m.reason) }}</div>
              <div class="text-xs text-gray-400">{{ lockHelpText(m.reason) }}</div>
            </div>
            <div class="flex flex-shrink-0 flex-wrap items-center gap-2">
              <NuxtLink v-if="m.reason === 'PLAN'" to="/my-plan" class="text-xs font-semibold text-workplace-red hover:underline">Ver planes</NuxtLink>
              <template v-if="stateOf(m).kind === 'waiting'">
                <span class="rounded-full bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700">
                  Solicitado el {{ formatDay((stateOf(m) as any).since) }}
                </span>
              </template>
              <button
                v-else
                type="button"
                class="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:border-workplace-red hover:text-workplace-red disabled:cursor-wait disabled:opacity-60"
                :disabled="requesting !== null"
                @click="requestModule(m)"
              >
                {{ requesting === m.module ? 'Enviando…' : stateOf(m).kind === 'retry' ? 'Volver a pedirlo' : 'Solicitar activación' }}
              </button>
            </div>
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

import { ref, computed, onMounted } from 'vue'
import { Squares2X2Icon, ExclamationTriangleIcon, XMarkIcon, CheckCircleIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import { useSettings } from '~/composables/commerce/useSettings'
import { useModules } from '~/composables/commerce/useModules'
import { useModuleCatalog } from '~/composables/commerce/useModuleCatalog'
import { useApi } from '~/composables/core/useApi'
import { useToast } from '~/composables/ui/useToast'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { lockHelpText, lockReasonText, requestState, sortLocked, type LockedModule } from '~/utils/lockedModules'

const { error, successMsg, saving, loadModuleSettings, saveModuleSettings } = useSettings()
const { invalidate: invalidateModules, loadModules } = useModules()
const { labels: MODULE_LABELS, load: loadModuleCatalog } = useModuleCatalog()

const loading = ref(true)
const route = useRoute()
const { get, post } = useApi()
const toast = useToast()

// Módulos que la cuenta no tiene. `?module=services` (desde Mi tienda) lo destaca.
const locked = ref<LockedModule[]>([])
const requesting = ref<string | null>(null)
const focusModule = computed(() => (typeof route.query.module === 'string' ? route.query.module : null))
const sortedLocked = computed(() => sortLocked(locked.value, focusModule.value, MODULE_LABELS.value))
const stateOf = (m: LockedModule) => requestState(m.requestedAt)
const formatDay = (d: Date) => d.toLocaleDateString('es', { day: 'numeric', month: 'short' })

async function loadLocked() {
  try {
    const res = await get<{ data: LockedModule[] }>('/plans/locked-modules')
    locked.value = res.data
  } catch {
    locked.value = [] // sin la lista, la pantalla sigue sirviendo para activar/desactivar
  }
}

async function requestModule(m: LockedModule) {
  if (requesting.value) return
  requesting.value = m.module
  try {
    const res = await post<{ data: { requestedAt: string; notified: boolean } }>('/plans/module-requests', { module: m.module })
    m.requestedAt = res.data.requestedAt
    toast.success('Solicitud enviada', 'Un administrador la revisará y te avisaremos si cambia tu cuenta.')
  } catch (err) {
    toast.error('No pudimos enviar la solicitud', getApiErrorMessage(err, 'Inténtalo de nuevo'))
  } finally {
    requesting.value = null
  }
}
const availableModules = ref<string[]>([])
const disabledModules = ref<string[]>([])

const activeCount = computed(() => availableModules.value.filter((m) => !disabledModules.value.includes(m)).length)

function isEnabled(module: string) {
  return !disabledModules.value.includes(module)
}

async function toggle(module: string) {
  // Un cambio a la vez: dos guardados seguidos se pisaban y el último
  // respondía con el estado del primero.
  if (saving.value !== null) return
  const next = isEnabled(module)
    ? [...disabledModules.value, module]
    : disabledModules.value.filter((m) => m !== module)

  const previous = disabledModules.value
  disabledModules.value = next // optimistic

  const ok = await saveModuleSettings(next)
  if (!ok) {
    disabledModules.value = previous // rollback
    return
  }
  // El sidebar comparte el mismo estado singleton de useModules() — invalidar +
  // recargar aquí actualiza también lo que el sidebar ve, sin recargar la página.
  invalidateModules()
  await loadModules()
}

onMounted(async () => {
  loading.value = true
  await Promise.all([loadModuleCatalog(), loadLocked()])
  const data = await loadModuleSettings()
  if (data) {
    availableModules.value = data.availableModules
    disabledModules.value = data.disabledModules
  }
  loading.value = false
})
</script>

<style scoped>
.fade-enter-active,
.fade-leave-active { transition: opacity 0.3s ease; }
.fade-enter-from,
.fade-leave-to { opacity: 0; }
</style>
