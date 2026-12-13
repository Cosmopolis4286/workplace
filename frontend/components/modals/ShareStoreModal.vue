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

            <div class="p-6 flex flex-col items-center gap-4">
              <!-- Con perfil disponible se elige qué enlace compartir: la tienda
                   (para clientes) o el perfil (para presentarte). -->
              <div v-if="profileUrl" class="w-full grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1" role="tablist" aria-label="Qué compartir">
                <button
                  v-for="opt in targets"
                  :key="opt.value"
                  type="button"
                  role="tab"
                  :aria-selected="target === opt.value"
                  class="rounded-lg py-1.5 text-sm font-semibold transition"
                  :class="target === opt.value ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'"
                  @click="target = opt.value"
                >
                  {{ opt.label }}
                </button>
              </div>
              <p v-if="profileUrl" class="-mt-2 text-xs text-gray-400 text-center">
                {{ target === 'store' ? 'Para clientes: abre el catálogo y pueden pedir.' : 'Para presentarte: tarjeta, bio de redes, currículum.' }}
              </p>

              <div class="h-48 w-48 rounded-2xl overflow-hidden bg-gray-50 flex items-center justify-center">
                <img v-if="qrDataUrl" :src="qrDataUrl" alt="Código QR" class="h-full w-full object-contain">
                <div v-else class="h-8 w-8 border-2 border-gray-300 border-t-transparent rounded-full animate-spin" />
              </div>

              <p class="text-xs text-gray-400 text-center break-all">{{ currentUrl }}</p>

              <!-- WhatsApp es el canal de venta en la zona: el cliente abre el
                   enlace y pide dentro de WorkPlace (la venta queda registrada). -->
              <a
                :href="whatsappUrl"
                target="_blank"
                rel="noopener"
                class="w-full py-2.5 bg-[#25D366] text-white font-semibold rounded-xl hover:brightness-95 transition text-sm flex items-center justify-center gap-2"
              >
                <ChatBubbleLeftRightIcon class="h-4 w-4" />
                Enviar por WhatsApp
              </a>

              <div class="w-full flex gap-2">
                <button
                  class="flex-1 py-2.5 border-2 border-gray-200 text-gray-700 font-semibold rounded-xl hover:bg-gray-50 transition-colors text-sm flex items-center justify-center gap-2"
                  @click="copyLink"
                >
                  <CheckIcon v-if="copied" class="h-4 w-4 text-green-500" />
                  <LinkIcon v-else class="h-4 w-4" />
                  {{ copied ? 'Copiado' : 'Copiar link' }}
                </button>
                <button
                  v-if="canNativeShare"
                  class="flex-1 py-2.5 bg-workplace-red text-white font-semibold rounded-xl hover:bg-red-700 transition-colors text-sm flex items-center justify-center gap-2"
                  @click="nativeShare"
                >
                  <ShareIcon class="h-4 w-4" />
                  Compartir
                </button>
              </div>
              <button
                v-if="highlights?.length && target === 'store'"
                type="button"
                class="w-full py-2.5 border-2 border-gray-200 text-gray-700 font-semibold rounded-xl hover:bg-gray-50 transition-colors text-sm"
                :disabled="generatingImage"
                @click="downloadStatusImage"
              >
                {{ generatingImage ? 'Preparando imagen…' : 'Descargar imagen para el estado' }}
              </button>
              <a
                v-if="qrDataUrl"
                :href="qrDataUrl"
                :download="qrFileName"
                class="text-xs font-semibold text-gray-500 hover:text-gray-800 underline"
              >
                Descargar solo el QR (para imprimir)
              </a>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { XMarkIcon, LinkIcon, ShareIcon, CheckIcon, ChatBubbleLeftRightIcon } from '@heroicons/vue/24/outline'
import { useQrCode } from '~/composables/core/useQrCode'
import { useStoreStatusImage, type StatusHighlight } from '~/composables/catalog/useStoreStatusImage'

const props = defineProps<{
  modelValue: boolean
  url: string
  // Enlace al perfil público. Si se envía, el modal deja elegir entre la
  // tienda (por defecto) y el perfil.
  profileUrl?: string
  title?: string
  // Hasta 3 productos con precio ya formateado: con ellos se arma la imagen
  // para el estado de WhatsApp / historia de Instagram.
  highlights?: StatusHighlight[]
}>()

type ShareTarget = 'store' | 'profile'
const targets: { value: ShareTarget; label: string }[] = [
  { value: 'store', label: 'Tienda' },
  { value: 'profile', label: 'Perfil' },
]
const target = ref<ShareTarget>('store')
const currentUrl = computed(() =>
  target.value === 'profile' && props.profileUrl ? props.profileUrl : props.url,
)

const { generate: generateStatusImage } = useStoreStatusImage()
const generatingImage = ref(false)

async function downloadStatusImage() {
  if (!props.highlights?.length) return
  generatingImage.value = true
  try {
    const dataUrl = await generateStatusImage({
      title: props.title ?? 'Mi tienda',
      url: currentUrl.value,
      highlights: props.highlights,
    })
    const a = document.createElement('a')
    a.href = dataUrl
    a.download = qrFileName.value.replace(/^qr-/, 'estado-')
    a.click()
  } finally {
    generatingImage.value = false
  }
}

defineEmits<{
  'update:modelValue': [val: boolean]
}>()

const { generateQrDataUrl } = useQrCode()
const qrDataUrl = ref<string | null>(null)
const copied = ref(false)
const canNativeShare = typeof navigator !== 'undefined' && !!navigator.share

// wa.me/?text abre WhatsApp (app o web) con el mensaje listo para elegir el
// contacto o el estado; no hace falta ningún número ni la API de pago.
const whatsappUrl = computed(() => {
  const name = props.title?.trim()
  const url = currentUrl.value
  const text = target.value === 'profile'
    ? name ? `Conoce a ${name} en WorkPlace 👉 ${url}` : `Conóceme en WorkPlace 👉 ${url}`
    : name ? `Mira ${name} en WorkPlace y haz tu pedido aquí 👉 ${url}` : `Haz tu pedido aquí 👉 ${url}`
  return `https://wa.me/?text=${encodeURIComponent(text)}`
})
const qrFileName = computed(() => {
  const base = (props.title ?? 'tienda').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tienda'
  return `qr-${base}${target.value === 'profile' ? '-perfil' : ''}.png`
})

// El QR se regenera al abrir y al cambiar entre tienda y perfil. Si se cambia
// rápido, solo se aplica el último resultado.
let qrRun = 0
watch([() => props.modelValue, currentUrl], async ([open, url]) => {
  if (!open) return
  const run = ++qrRun
  qrDataUrl.value = null
  const data = await generateQrDataUrl(url, { width: 220 })
  if (run === qrRun) qrDataUrl.value = data
}, { immediate: true })

// Cada vez que se abre vuelve a la tienda, que es lo que casi siempre se comparte.
watch(() => props.modelValue, (open) => { if (open) target.value = 'store' })

async function copyLink() {
  try {
    await navigator.clipboard.writeText(currentUrl.value)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch {
    // Clipboard API puede fallar sin permisos/HTTPS — el link ya está
    // visible en pantalla como fallback silencioso.
  }
}

async function nativeShare() {
  try {
    await navigator.share({ title: props.title, url: currentUrl.value })
  } catch {
    // AbortError si el usuario cancela el share sheet — no es un error real.
  }
}
</script>
