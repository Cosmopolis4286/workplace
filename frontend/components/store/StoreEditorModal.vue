<template>
  <Teleport to="body">
    <Transition
      enter-active-class="duration-300 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="duration-200 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="modelValue"
        class="fixed inset-0 z-[250] flex items-end justify-center sm:items-stretch sm:justify-end"
        role="dialog"
        aria-modal="true"
        aria-labelledby="store-editor-title"
      >
        <div class="absolute inset-0 bg-black/40" @click="close" />

        <!-- Hoja desde abajo en el móvil; panel lateral en pantallas grandes (la tienda queda a la vista) -->
        <div class="relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-h-none sm:max-w-md sm:rounded-none">
          <div class="flex justify-center pb-1 pt-3 sm:hidden">
            <div class="h-1 w-10 rounded-full bg-gray-200" />
          </div>
          <div class="flex items-center justify-between border-b border-gray-100 px-5 pb-3 pt-4">
            <div>
              <h2 id="store-editor-title" class="text-lg font-black text-gray-900">Personalizar mi tienda</h2>
              <p class="text-xs text-gray-500">Los cambios se ven al instante en tu tienda.</p>
            </div>
            <button
              type="button"
              class="flex h-8 w-8 items-center justify-center rounded-xl bg-gray-100 text-gray-500 hover:bg-gray-200"
              aria-label="Cerrar"
              @click="close"
            >
              <XMarkIcon class="h-4 w-4" />
            </button>
          </div>

          <div class="flex-1 space-y-6 overflow-y-auto px-5 py-5">
            <p v-if="loading" class="text-sm text-gray-500">Cargando tu tienda…</p>
            <p v-else-if="!commerce" class="text-sm text-gray-500">
              No encontramos los datos de tu tienda. Ábrela desde
              <NuxtLink to="/my-store" class="font-semibold underline" @click="close">Mi tienda</NuxtLink>.
            </p>
            <template v-else>
              <!-- Visible o escondida: el interruptor más importante, a mano -->
              <div class="flex items-start justify-between gap-4 rounded-2xl bg-gray-50 p-4">
                <div>
                  <p class="text-sm font-semibold text-gray-900">Tienda visible para los clientes</p>
                  <p class="mt-0.5 text-xs text-gray-500">
                    {{ commerce.isPublic === false
                      ? 'Escondida: solo tú la ves. Nadie puede encontrarla ni pedir.'
                      : 'Publicada: se ve en tu enlace, en tu perfil y en las búsquedas.' }}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  :aria-checked="commerce.isPublic !== false"
                  aria-label="Tienda visible para los clientes"
                  class="relative mt-0.5 h-6 w-11 flex-shrink-0 rounded-full transition-colors disabled:opacity-60"
                  :class="commerce.isPublic !== false ? 'bg-green-500' : 'bg-gray-300'"
                  :disabled="togglingVisibility"
                  @click="toggleVisibility"
                >
                  <span
                    class="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform"
                    :class="commerce.isPublic !== false ? 'translate-x-5' : 'translate-x-0'"
                  />
                </button>
              </div>

              <StoreAppearance embedded :store-url="storeUrl" @saved="$emit('saved')" />

              <div class="flex flex-wrap gap-2 border-t border-gray-100 pt-4 text-sm">
                <NuxtLink to="/menu" class="font-semibold text-gray-700 underline" @click="close">Gestionar productos</NuxtLink>
                <span class="text-gray-300" aria-hidden="true">·</span>
                <NuxtLink to="/my-store" class="font-semibold text-gray-700 underline" @click="close">Más ajustes de la tienda</NuxtLink>
              </div>
            </template>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { XMarkIcon } from '@heroicons/vue/24/outline'
import StoreAppearance from '~/components/store/StoreAppearance.vue'
import { useSettings } from '~/composables/commerce/useSettings'

// Editor de la tienda para su dueño, abierto desde la propia tienda o desde el
// perfil: no hace falta ir a Mi tienda para cambiar cómo se ve.
const props = defineProps<{ modelValue: boolean; storeUrl?: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean]; saved: [] }>()

const { commerce, loadSettings, saveCommerceInfo } = useSettings()
const loading = ref(false)
const togglingVisibility = ref(false)

function close() { emit('update:modelValue', false) }

// Escape cierra el panel aunque el foco esté fuera de él.
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') close()
}

// Los ajustes se cargan al abrir (la tienda pública no los trae completos).
watch(() => props.modelValue, async (open) => {
  if (typeof document === 'undefined') return
  document.removeEventListener('keydown', onKeydown)
  if (!open) return
  document.addEventListener('keydown', onKeydown)
  loading.value = true
  try { await loadSettings() } finally { loading.value = false }
})

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') document.removeEventListener('keydown', onKeydown)
})

async function toggleVisibility() {
  if (!commerce.value) return
  togglingVisibility.value = true
  try {
    const ok = await saveCommerceInfo({ isPublic: commerce.value.isPublic === false })
    if (ok) emit('saved')
  } finally {
    togglingVisibility.value = false
  }
}
</script>
