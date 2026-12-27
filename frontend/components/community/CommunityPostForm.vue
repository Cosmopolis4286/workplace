<template>
  <form class="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm space-y-3" @submit.prevent="submit">
    <div class="flex flex-wrap gap-2" role="group" aria-label="Tipo de publicación">
      <button
        v-for="t in POST_TYPES" :key="t.value" type="button"
        class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
        :class="type === t.value ? 'bg-workplace-red text-white border-workplace-red' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'"
        :aria-pressed="type === t.value"
        @click="type = t.value"
      >{{ t.emoji }} {{ t.label }}</button>
    </div>

    <input
      v-model="title" type="text" maxlength="100" required :placeholder="typeMeta(type).placeholder" aria-label="Título"
      class="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-workplace-red"
    />
    <textarea
      v-model="body" rows="2" maxlength="500" placeholder="Más detalles (opcional)" aria-label="Detalles"
      class="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-workplace-red"
    />

    <div class="grid gap-3 sm:grid-cols-2">
      <input
        v-if="type === 'SELL'" v-model.number="price" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Precio en $ (0 = gratis)" aria-label="Precio en dólares"
        class="rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:border-workplace-red"
      />
      <input
        v-model="parish" type="text" maxlength="80" placeholder="Sector o parroquia (opcional)" aria-label="Sector o parroquia"
        class="rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:border-workplace-red"
      />
    </div>

    <div>
      <div class="flex flex-wrap items-center gap-2">
        <div v-for="(url, i) in photos" :key="url" class="relative h-16 w-16 overflow-hidden rounded-xl bg-gray-100">
          <img :src="assetSrc(url)" alt="Foto de la publicación" class="h-full w-full object-cover" />
          <button type="button" class="absolute right-0.5 top-0.5 rounded-full bg-black/60 px-1.5 text-xs leading-5 text-white" aria-label="Quitar foto" @click="photos.splice(i, 1)">×</button>
        </div>
        <label v-if="photos.length < 3" class="flex h-16 w-16 cursor-pointer items-center justify-center rounded-xl border border-dashed border-gray-300 text-center text-[11px] text-gray-500 hover:bg-gray-50" :class="{ 'opacity-50': uploading }">
          {{ uploading ? 'Subiendo…' : '📷 Foto' }}
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple class="hidden" :disabled="uploading" @change="onPhotos" />
        </label>
      </div>
      <p class="mt-1 text-[11px] text-gray-400">Hasta 3 fotos. Se reducen solas para gastar pocos datos.</p>
    </div>

    <label class="flex items-start gap-2 text-xs text-gray-600">
      <input v-model="allowWhatsapp" type="checkbox" class="mt-0.5" />
      Que los vecinos con sesión me escriban por WhatsApp (verán mi número).
    </label>

    <p class="text-[11px] text-gray-400">
      Nexo es solo para lo útil de la zona: ayuda, ventas, avisos y perdidos. Sin política, religión ni enlaces: esas publicaciones se revisan antes de mostrarse. Los pagos se acuerdan entre ustedes; no pagues por adelantado a desconocidos.
    </p>

    <p v-if="error" class="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">{{ error }}</p>

    <div class="flex justify-end gap-2">
      <button type="button" class="rounded-xl px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50" @click="$emit('cancel')">Cancelar</button>
      <button type="submit" :disabled="saving || uploading || title.trim().length < 3" class="rounded-xl bg-workplace-red px-5 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
        {{ saving ? 'Publicando…' : 'Publicar' }}
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import { compressImage } from '~/utils/imageCompress'
import { POST_TYPES, typeMeta, type PostType } from '~/utils/community'

const props = defineProps<{ municipality: string }>()
const emit = defineEmits<{ (e: 'created', result: { id: string; inReview: boolean }): void; (e: 'cancel'): void }>()

const { post } = useApi()
const { getAssetUrl } = useAssetUrl()
const assetSrc = (p: string) => getAssetUrl(p, { width: 160 }) ?? ''
const type = ref<PostType>('NEED')
const title = ref('')
const body = ref('')
const price = ref<number | null>(null)
const parish = ref('')
const allowWhatsapp = ref(true)
const saving = ref(false)
const photos = ref<string[]>([])
const uploading = ref(false)
const error = ref('')

async function onPhotos(e: Event) {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files ?? []).slice(0, 3 - photos.value.length)
  input.value = ''
  if (!files.length || uploading.value) return
  uploading.value = true
  error.value = ''
  try {
    const form = new FormData()
    for (const f of files) form.append('files', await compressImage(f))
    const res = await post<{ data: { url: string }[] }>('/community/photos', form)
    photos.value = [...photos.value, ...res.data.map(f => f.url)].slice(0, 3)
  } catch (err) {
    error.value = getApiErrorMessage(err, 'No se pudo subir la foto. Intenta con otra o revisa tu conexión.')
  } finally {
    uploading.value = false
  }
}

async function submit() {
  if (saving.value) return
  saving.value = true
  error.value = ''
  try {
    const res = await post<{ data: { id: string; inReview: boolean } }>('/community/posts', {
      type: type.value,
      title: title.value.trim(),
      body: body.value.trim() || undefined,
      priceUsd: type.value === 'SELL' && price.value != null && price.value !== ('' as unknown) ? price.value : undefined,
      municipality: props.municipality || undefined,
      parish: parish.value.trim() || undefined,
      allowWhatsapp: allowWhatsapp.value,
      photos: photos.value.length ? photos.value : undefined,
    })
    emit('created', res.data)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo publicar. Revisa tu conexión e intenta de nuevo.')
  } finally {
    saving.value = false
  }
}
</script>
