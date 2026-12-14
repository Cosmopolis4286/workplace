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
      <div v-if="modelValue" class="fixed inset-0 z-[250] flex items-end sm:items-center justify-center p-0 sm:p-4" @click.self="$emit('update:modelValue', false)">
        <div class="absolute inset-0 bg-black/50 backdrop-blur-sm" @click="$emit('update:modelValue', false)" />

        <Transition
          enter-active-class="duration-300 ease-out"
          enter-from-class="opacity-0 translate-y-full sm:translate-y-4 sm:scale-95"
          enter-to-class="opacity-100 translate-y-0 sm:scale-100"
          leave-active-class="duration-200 ease-in"
          leave-from-class="opacity-100 translate-y-0 sm:scale-100"
          leave-to-class="opacity-0 translate-y-full sm:translate-y-4 sm:scale-95"
        >
          <div v-if="modelValue" class="relative w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden">
            <div class="flex justify-center pt-3 pb-1 sm:hidden">
              <div class="w-10 h-1 rounded-full bg-gray-200" />
            </div>

            <div class="flex items-center justify-between px-5 pt-4 pb-3 border-b border-gray-100">
              <h3 class="font-bold text-gray-900 text-lg">Compartir</h3>
              <button class="w-8 h-8 rounded-xl bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors" @click="$emit('update:modelValue', false)">
                <XMarkIcon class="h-4 w-4 text-gray-500" />
              </button>
            </div>

            <div class="p-6 max-h-[80vh] overflow-y-auto">
              <!-- Se monta al abrir: siempre empieza en la tienda y regenera el QR. -->
              <StoreShareKit :url="url" :profile-url="profileUrl" :title="title" :brand="brand" :highlights="highlights" />
            </div>
          </div>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'
import { XMarkIcon } from '@heroicons/vue/24/outline'
import StoreShareKit from '~/components/store/StoreShareKit.vue'
import type { StatusHighlight } from '~/composables/catalog/useStoreStatusImage'

const props = defineProps<{
  modelValue: boolean
  url: string
  // Enlace al perfil público. Si se envía, el modal deja elegir entre la
  // tienda (por defecto) y el perfil.
  profileUrl?: string
  title?: string
  brand?: string
  // Hasta 3 productos con precio ya formateado: con ellos se arma la imagen
  // para el estado de WhatsApp / historia de Instagram.
  highlights?: StatusHighlight[]
}>()

const emit = defineEmits<{
  'update:modelValue': [val: boolean]
}>()

// Esc cierra el modal (el listener va en document: el div del modal no tiene foco).
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('update:modelValue', false)
}
watch(() => props.modelValue, (open) => {
  if (typeof document === 'undefined') return
  if (open) document.addEventListener('keydown', onKeydown)
  else document.removeEventListener('keydown', onKeydown)
}, { immediate: true })
onBeforeUnmount(() => {
  if (typeof document !== 'undefined') document.removeEventListener('keydown', onKeydown)
})
</script>
