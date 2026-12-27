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
      <button type="submit" :disabled="saving || title.trim().length < 3" class="rounded-xl bg-workplace-red px-5 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
        {{ saving ? 'Publicando…' : 'Publicar' }}
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { POST_TYPES, typeMeta, type PostType } from '~/utils/community'

const props = defineProps<{ municipality: string }>()
const emit = defineEmits<{ (e: 'created', result: { id: string; inReview: boolean }): void; (e: 'cancel'): void }>()

const { post } = useApi()
const type = ref<PostType>('NEED')
const title = ref('')
const body = ref('')
const price = ref<number | null>(null)
const parish = ref('')
const allowWhatsapp = ref(true)
const saving = ref(false)
const error = ref('')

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
    })
    emit('created', res.data)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'No se pudo publicar. Revisa tu conexión e intenta de nuevo.')
  } finally {
    saving.value = false
  }
}
</script>
