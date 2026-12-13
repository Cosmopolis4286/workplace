<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="modelValue" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" @click.self="close()">
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
          <div class="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <h3 class="font-bold text-gray-900 text-lg">Nueva publicación</h3>
            <button @click="close()"><XMarkIcon class="h-5 w-5 text-gray-400" /></button>
          </div>
  
          <div class="p-5 space-y-4">
            <!-- Dropzone -->
            <div
              class="border-2 border-dashed border-gray-200 rounded-xl p-6 text-center cursor-pointer hover:border-workplace-red transition-colors"
              @click="triggerFileInput"
              @dragover.prevent
              @drop.prevent="onDrop"
            >
              <input ref="fileInput" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime" class="hidden" @change="onFileChange">
              <template v-if="newPostFiles.length === 0">
                <PhotoIcon class="h-10 w-10 text-gray-300 mx-auto mb-2" />
                <p class="text-sm text-gray-400">Arrastra o haz clic para subir fotos/videos</p>
                <p class="text-xs text-gray-300 mt-1">Máximo 10 archivos · 50 MB c/u</p>
              </template>
              <div v-else class="flex flex-wrap gap-2 justify-center">
                <div v-for="(f, i) in newPostPreviews" :key="i" class="relative h-20 w-20 rounded-lg overflow-hidden bg-gray-100">
                  <img v-if="f.type === 'image'" :src="f.preview" class="h-full w-full object-cover">
                  <div v-else class="h-full w-full flex items-center justify-center bg-gray-800">
                    <PlayCircleIcon class="h-8 w-8 text-white" />
                  </div>
                  <button
                    class="absolute top-0.5 right-0.5 h-5 w-5 rounded-full bg-black/60 text-white flex items-center justify-center"
                    @click.stop="removeFile(i)"
                  >×</button>
                </div>
                <button class="h-20 w-20 rounded-lg border-2 border-dashed border-gray-200 flex items-center justify-center text-gray-300 hover:border-workplace-red" @click.stop="triggerFileInput">
                  <PlusCircleIcon class="h-8 w-8" />
                </button>
              </div>
            </div>
  
            <!-- Caption -->
            <textarea
              v-model="newPostCaption"
              rows="3"
              class="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-workplace-red/20 focus:border-workplace-red resize-none text-sm"
              placeholder="Escribe una descripción..."
              maxlength="2200"
            />
            <p class="text-xs text-gray-400 text-right">{{ newPostCaption.length }}/2200</p>
  
            <!-- Error -->
            <p v-if="postError" class="text-sm text-red-500">{{ postError }}</p>
          </div>
  
          <div class="flex justify-end gap-3 px-5 pb-5">
            <button class="px-5 py-2 text-gray-500 font-medium hover:text-gray-700" @click="close()">Cancelar</button>
            <button
              :disabled="newPostFiles.length === 0 || creatingPost"
              class="px-6 py-2.5 bg-workplace-red text-white font-semibold rounded-xl disabled:opacity-50 hover:bg-red-600 transition-colors flex items-center gap-2"
              @click="handleCreatePost"
            >
              <span v-if="creatingPost" class="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              Publicar
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { XMarkIcon, PhotoIcon, PlusCircleIcon, PlayCircleIcon } from '@heroicons/vue/24/outline'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'

// Formulario de "Nueva publicación". El padre decide cómo subir y crear
// (submit); aquí viven los archivos, las vistas previas y el error.
const props = defineProps<{
  modelValue: boolean
  submit: (caption: string, files: File[]) => Promise<void>
}>()
const emit = defineEmits<{ (e: 'update:modelValue', v: boolean): void }>()

const newPostCaption = ref('')
const newPostFiles = ref<File[]>([])
const newPostPreviews = ref<{ preview: string; type: 'image' | 'video' }[]>([])
const creatingPost = ref(false)
const postError = ref('')
const fileInput = ref<HTMLInputElement | null>(null)

function close() { emit('update:modelValue', false) }

watch(() => props.modelValue, (open) => { if (open) postError.value = '' })

function triggerFileInput() { fileInput.value?.click() }

function processFiles(files: FileList | File[]) {
  const arr = Array.from(files)
  const remaining = 10 - newPostFiles.value.length
  const toAdd = arr.slice(0, remaining)
  toAdd.forEach(f => {
    newPostFiles.value.push(f)
    const isVideo = f.type.startsWith('video')
    if (isVideo) {
      newPostPreviews.value.push({ preview: '', type: 'video' })
    } else {
      const reader = new FileReader()
      const idx = newPostPreviews.value.length
      newPostPreviews.value.push({ preview: '', type: 'image' })
      reader.onload = e => { newPostPreviews.value[idx].preview = e.target?.result as string }
      reader.readAsDataURL(f)
    }
  })
}

function onFileChange(e: Event) { processFiles((e.target as HTMLInputElement).files ?? []) }
function onDrop(e: DragEvent) { processFiles(e.dataTransfer?.files ?? []) }
function removeFile(i: number) {
  newPostFiles.value.splice(i, 1)
  newPostPreviews.value.splice(i, 1)
}

async function handleCreatePost() {
  if (newPostFiles.value.length === 0) return
  creatingPost.value = true
  postError.value = ''
  try {
    await props.submit(newPostCaption.value, newPostFiles.value)
    close()
    newPostCaption.value = ''
    newPostFiles.value = []
    newPostPreviews.value = []
  } catch (e: any) {
    postError.value = getApiErrorMessage(e, 'Error al publicar')
  } finally {
    creatingPost.value = false
  }
}
</script>
