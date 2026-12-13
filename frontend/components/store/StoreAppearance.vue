<template>
  <section :class="embedded ? '' : 'card-premium p-6'" :aria-labelledby="embedded ? undefined : 'appearance-title'">
    <div v-if="!embedded" class="flex items-start justify-between gap-3">
      <div>
        <h2 id="appearance-title" class="text-lg font-bold text-gray-900">Apariencia de tu tienda</h2>
        <p class="mt-1 text-sm text-gray-500">Dale tu estilo: color, fotos, un aviso y cómo se ve tu catálogo.</p>
      </div>
      <a v-if="storeUrl" :href="storeUrl" target="_blank" rel="noopener" class="store-action flex-shrink-0">Ver resultado</a>
    </div>

    <!-- Fotos: propias de la tienda o las del perfil -->
    <div :class="['grid gap-4 sm:grid-cols-[auto_1fr]', embedded ? '' : 'mt-5']">
      <div>
        <p class="mb-1.5 text-sm font-semibold text-gray-800">Logo</p>
        <div class="flex items-center gap-3">
          <div class="h-20 w-20 overflow-hidden rounded-2xl bg-gray-100 ring-1 ring-gray-200">
            <img v-if="logoSrc" :src="logoSrc" alt="Logo de la tienda" class="h-full w-full object-cover">
          </div>
          <div class="flex flex-col gap-1.5">
            <label class="store-action cursor-pointer">
              {{ commerce?.storeLogo ? 'Cambiar' : 'Subir logo' }}
              <input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" :disabled="busy" @change="onFile('logo', $event)">
            </label>
            <button v-if="commerce?.storeLogo" type="button" class="text-xs font-semibold text-gray-500 hover:text-gray-800 underline" :disabled="busy" @click="removeImage('logo')">
              Usar la foto de mi perfil
            </button>
            <p v-else class="text-xs text-gray-400">Ahora usa la foto de tu perfil.</p>
          </div>
        </div>
      </div>
      <div>
        <p class="mb-1.5 text-sm font-semibold text-gray-800">Portada</p>
        <div class="flex items-center gap-3">
          <div class="h-20 w-40 flex-shrink-0 overflow-hidden rounded-xl bg-gray-100 ring-1 ring-gray-200">
            <img v-if="bannerSrc" :src="bannerSrc" alt="Portada de la tienda" class="h-full w-full object-cover">
          </div>
          <div class="flex flex-col gap-1.5">
            <label class="store-action cursor-pointer">
              {{ commerce?.storeBanner ? 'Cambiar' : 'Subir portada' }}
              <input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" :disabled="busy" @change="onFile('banner', $event)">
            </label>
            <button v-if="commerce?.storeBanner" type="button" class="text-xs font-semibold text-gray-500 hover:text-gray-800 underline" :disabled="busy" @click="removeImage('banner')">
              Usar la portada de mi perfil
            </button>
            <p v-else class="text-xs text-gray-400">Ahora usa la portada de tu perfil.</p>
          </div>
        </div>
      </div>
    </div>

    <!-- Color de marca -->
    <fieldset class="mt-6">
      <legend class="text-sm font-semibold text-gray-800">Color de tu marca</legend>
      <div class="mt-2 flex flex-wrap gap-2">
        <button
          v-for="c in BRAND_COLORS"
          :key="c.key"
          type="button"
          class="flex h-9 w-9 items-center justify-center rounded-full ring-offset-2 transition focus:outline-none focus-visible:ring-2"
          :class="draft.brandColor === c.key ? 'ring-2 ring-gray-900' : 'ring-0 hover:ring-2 hover:ring-gray-300'"
          :style="{ backgroundColor: c.main }"
          :aria-label="c.label"
          :aria-pressed="draft.brandColor === c.key"
          :title="c.label"
          @click="draft.brandColor = c.key"
        >
          <span v-if="draft.brandColor === c.key" class="text-sm font-bold text-white" aria-hidden="true">✓</span>
        </button>
      </div>
      <p class="mt-1.5 text-xs text-gray-400">Tiñe botones, etiquetas y la portada de tu tienda. Todos los colores se leen bien sobre texto blanco.</p>
    </fieldset>

    <!-- Aviso -->
    <div class="mt-6">
      <label for="store-announcement" class="text-sm font-semibold text-gray-800">Aviso destacado</label>
      <input
        id="store-announcement"
        v-model="draft.announcement"
        type="text"
        :maxlength="MAX_ANNOUNCEMENT"
        placeholder="Ej.: Envíos gratis hoy · Cerrado el lunes por feriado"
        class="input-field mt-1.5"
      >
      <div class="mt-1 flex items-center justify-between text-xs text-gray-400">
        <span>Sale en una franja de color arriba de tu tienda. Déjalo vacío para quitarlo.</span>
        <span>{{ draft.announcement.length }}/{{ MAX_ANNOUNCEMENT }}</span>
      </div>
      <div v-if="draft.announcement.trim()" class="mt-3">
        <label for="store-announcement-end" class="text-xs font-semibold text-gray-700">Mostrar hasta (opcional)</label>
        <input id="store-announcement-end" v-model="draft.announcementEndsAt" type="datetime-local" class="input-field mt-1">
        <p v-if="endsInvalid" class="mt-1 text-xs text-amber-600">Elige una fecha futura o déjalo vacío.</p>
      </div>
    </div>

    <!-- Estilo del catálogo -->
    <fieldset class="mt-6">
      <legend class="text-sm font-semibold text-gray-800">Cómo se ve tu catálogo</legend>
      <div class="mt-2 grid gap-2 sm:grid-cols-3">
        <label
          v-for="l in CATALOG_LAYOUTS"
          :key="l.value"
          class="cursor-pointer rounded-xl border-2 p-3 text-sm transition"
          :class="draft.catalogLayout === l.value ? 'border-gray-900 bg-gray-50' : 'border-gray-200 hover:border-gray-300'"
        >
          <input v-model="draft.catalogLayout" type="radio" name="catalog-layout" :value="l.value" class="sr-only">
          <span class="font-semibold text-gray-900">{{ l.label }}</span>
          <span class="mt-0.5 block text-xs text-gray-500">{{ l.hint }}</span>
        </label>
      </div>
      <div class="mt-3 grid gap-2 sm:grid-cols-2">
        <label
          v-for="g in CATALOG_GROUPINGS"
          :key="g.value"
          class="cursor-pointer rounded-xl border-2 p-3 text-sm transition"
          :class="draft.catalogGrouping === g.value ? 'border-gray-900 bg-gray-50' : 'border-gray-200 hover:border-gray-300'"
        >
          <input v-model="draft.catalogGrouping" type="radio" name="catalog-grouping" :value="g.value" class="sr-only">
          <span class="font-semibold text-gray-900">Categorías: {{ g.label.toLowerCase() }}</span>
          <span class="mt-0.5 block text-xs text-gray-500">{{ g.hint }}</span>
        </label>
      </div>
      <p class="mt-2 text-xs text-gray-400">
        Para destacar productos, abre uno en <NuxtLink to="/menu" class="font-semibold underline">Productos</NuxtLink> y marca «Destacar en mi tienda» (hasta 6).
      </p>
    </fieldset>

    <div class="mt-6 flex items-center justify-end gap-3 border-t border-gray-100 pt-4">
      <button type="button" class="text-sm font-semibold text-gray-500 hover:text-gray-800 disabled:opacity-40" :disabled="!dirty || busy" @click="reset">
        Descartar cambios
      </button>
      <button type="button" class="rounded-xl bg-workplace-red px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50" :disabled="!dirty || busy || endsInvalid" @click="save">
        {{ saving ? 'Guardando…' : 'Guardar apariencia' }}
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useApi } from '~/composables/core/useApi'
import { useAssetUrl } from '~/composables/core/useAssetUrl'
import { useAuth } from '~/composables/auth/useAuth'
import { useSettings } from '~/composables/commerce/useSettings'
import { useToast } from '~/composables/ui/useToast'
import { fromLocalInput, toLocalInput } from '~/utils/promo'
import {
  BRAND_COLORS, CATALOG_GROUPINGS, CATALOG_LAYOUTS,
  normalizeGrouping, normalizeLayout,
} from '~/utils/storeTheme'

defineProps<{
  storeUrl?: string
  // Dentro de un modal: sin tarjeta ni encabezado propios.
  embedded?: boolean
}>()
// Algo se guardó (apariencia, logo o portada): quien lo muestra puede refrescarse.
const emit = defineEmits<{ saved: [] }>()

const MAX_ANNOUNCEMENT = 140

const { post, del } = useApi()
const { getAssetUrl } = useAssetUrl()
const { user } = useAuth()
const { commerce, saveCommerceInfo } = useSettings()
const toast = useToast()

interface Draft {
  brandColor: string
  announcement: string
  announcementEndsAt: string
  catalogLayout: string
  catalogGrouping: string
}

function fromCommerce(): Draft {
  const c = commerce.value
  return {
    brandColor: c?.brandColor ?? 'red',
    announcement: c?.announcement ?? '',
    announcementEndsAt: toLocalInput(c?.announcementEndsAt),
    catalogLayout: normalizeLayout(c?.catalogLayout),
    catalogGrouping: normalizeGrouping(c?.catalogGrouping),
  }
}

const draft = reactive<Draft>(fromCommerce())
const saving = ref(false)
const uploading = ref(false)
const busy = computed(() => saving.value || uploading.value)

watch(commerce, () => Object.assign(draft, fromCommerce()), { immediate: false })
function reset() { Object.assign(draft, fromCommerce()) }

const dirty = computed(() => {
  const base = fromCommerce()
  return (Object.keys(base) as (keyof Draft)[]).some(k => base[k] !== draft[k])
})
// Una fecha de fin vencida no tiene sentido: la API la rechaza.
const endsInvalid = computed(() => {
  if (!draft.announcement.trim() || !draft.announcementEndsAt) return false
  const iso = fromLocalInput(draft.announcementEndsAt)
  return iso === null || new Date(iso).getTime() <= Date.now()
})

const logoSrc = computed(() => getAssetUrl(commerce.value?.storeLogo || user.value?.avatar))
const bannerSrc = computed(() => getAssetUrl(commerce.value?.storeBanner || (user.value as any)?.coverImage))

async function save() {
  saving.value = true
  const text = draft.announcement.trim()
  const ok = await saveCommerceInfo({
    brandColor: draft.brandColor === 'red' ? null : draft.brandColor,
    announcement: text || null,
    announcementEndsAt: text ? fromLocalInput(draft.announcementEndsAt) : null,
    catalogLayout: draft.catalogLayout,
    catalogGrouping: draft.catalogGrouping,
  } as any)
  saving.value = false
  if (ok) {
    Object.assign(draft, fromCommerce())
    emit('saved')
  }
}

async function onFile(kind: 'logo' | 'banner', ev: Event) {
  const input = ev.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const fd = new FormData()
  fd.append('file', file)
  uploading.value = true
  try {
    const updated = await post<{ storeLogo: string | null; storeBanner: string | null }>(`/settings/commerce/image/${kind}`, fd)
    if (commerce.value) commerce.value = { ...commerce.value, storeLogo: updated.storeLogo, storeBanner: updated.storeBanner }
    toast.success(kind === 'logo' ? 'Logo actualizado' : 'Portada actualizada')
    emit('saved')
  } catch (err: any) {
    toast.error('No pudimos subir la imagen', err?.message)
  } finally {
    uploading.value = false
  }
}

async function removeImage(kind: 'logo' | 'banner') {
  uploading.value = true
  try {
    const updated = await del<{ storeLogo: string | null; storeBanner: string | null }>(`/settings/commerce/image/${kind}`)
    if (commerce.value) commerce.value = { ...commerce.value, storeLogo: updated.storeLogo, storeBanner: updated.storeBanner }
    toast.success(kind === 'logo' ? 'Ahora usa la foto de tu perfil' : 'Ahora usa la portada de tu perfil')
    emit('saved')
  } catch (err: any) {
    toast.error('No pudimos quitar la imagen', err?.message)
  } finally {
    uploading.value = false
  }
}
</script>
