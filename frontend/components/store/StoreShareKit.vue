<template>
  <div class="flex flex-col items-center gap-4">
    <!-- Con perfil disponible se elige qué enlace compartir: la tienda (para
         clientes) o el perfil (para presentarte). -->
    <div v-if="profileUrl" class="grid w-full grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1" role="tablist" aria-label="Qué compartir">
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
    <p v-if="profileUrl" class="-mt-2 text-center text-xs text-gray-400">
      {{ target === 'store' ? 'Para clientes: abre el catálogo y pueden pedir.' : 'Para presentarte: tarjeta, bio de redes, currículum.' }}
    </p>

    <!-- QR: cargando, listo o con error y reintento (nunca un giro eterno). -->
    <div class="flex h-48 w-48 items-center justify-center overflow-hidden rounded-2xl bg-gray-50" aria-live="polite">
      <img v-if="qrDataUrl" :src="qrDataUrl" alt="Código QR" class="h-full w-full object-contain">
      <div v-else-if="qrFailed" class="flex flex-col items-center gap-2 px-4 text-center">
        <p class="text-xs text-gray-500">No pudimos generar el QR.</p>
        <button type="button" class="store-action" @click="buildQr">Reintentar</button>
      </div>
      <div v-else class="h-8 w-8 animate-spin rounded-full border-2 border-gray-300 border-t-transparent" role="status" aria-label="Generando QR" />
    </div>

    <button
      type="button"
      class="max-w-full break-all rounded-lg px-2 py-1 text-center text-xs text-gray-500 transition hover:bg-gray-50 hover:text-gray-800"
      title="Copiar enlace"
      @click="copyLink"
    >
      {{ currentUrl }}
    </button>

    <!-- WhatsApp es el canal de venta en la zona: el cliente abre el enlace y
         pide dentro de WorkPlace (la venta queda registrada). -->
    <a
      :href="whatsappUrl"
      target="_blank"
      rel="noopener"
      class="flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] py-2.5 text-sm font-semibold text-white transition hover:brightness-95"
    >
      <ChatBubbleLeftRightIcon class="h-4 w-4" />
      Enviar por WhatsApp
    </a>

    <div class="flex w-full gap-2">
      <button
        type="button"
        class="flex flex-1 items-center justify-center gap-2 rounded-xl border-2 border-gray-200 py-2.5 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50"
        @click="copyLink"
      >
        <CheckIcon v-if="copied" class="h-4 w-4 text-green-500" />
        <LinkIcon v-else class="h-4 w-4" />
        {{ copied ? 'Copiado' : 'Copiar link' }}
      </button>
      <button
        v-if="canNativeShare"
        type="button"
        class="flex flex-1 items-center justify-center gap-2 rounded-xl bg-workplace-red py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700"
        @click="nativeShare"
      >
        <ShareIcon class="h-4 w-4" />
        Compartir
      </button>
    </div>

    <!-- Para imprimir o publicar -->
    <div class="grid w-full grid-cols-2 gap-2">
      <button type="button" class="store-action" :disabled="!qrDataUrl" @click="downloadQr">
        <ArrowDownTrayIcon class="h-4 w-4" />
        Descargar QR
      </button>
      <button type="button" class="store-action" :disabled="!qrDataUrl || busy === 'poster'" @click="printPoster">
        <PrinterIcon class="h-4 w-4" />
        {{ busy === 'poster' ? 'Preparando…' : 'Imprimir cartel' }}
      </button>
    </div>
    <button
      v-if="highlights?.length && target === 'store'"
      type="button"
      class="store-action w-full"
      :disabled="busy === 'status'"
      @click="downloadStatusImage"
    >
      {{ busy === 'status' ? 'Preparando imagen…' : 'Descargar imagen para el estado' }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ArrowDownTrayIcon, ChatBubbleLeftRightIcon, CheckIcon, LinkIcon, PrinterIcon, ShareIcon } from '@heroicons/vue/24/outline'
import { useQrCode } from '~/composables/core/useQrCode'
import { useToast } from '~/composables/ui/useToast'
import { useStoreStatusImage, type StatusHighlight } from '~/composables/catalog/useStoreStatusImage'
import { shareFileName, whatsappLink, type ShareTarget } from '~/utils/shareLinks'
import { renderPoster } from '~/utils/storePoster'
import { canShare, isNativeApp, saveDataUrl, shareLink } from '~/utils/nativeFile'

const props = defineProps<{
  url: string
  // Enlace al perfil público. Si se envía, deja elegir entre tienda y perfil.
  profileUrl?: string
  title?: string
  // Color de marca para el cartel.
  brand?: string
  // Hasta 3 productos con precio ya formateado: con ellos se arma la imagen
  // para el estado de WhatsApp / historia de Instagram.
  highlights?: StatusHighlight[]
}>()

const targets: { value: ShareTarget; label: string }[] = [
  { value: 'store', label: 'Tienda' },
  { value: 'profile', label: 'Perfil' },
]
const target = ref<ShareTarget>('store')
const currentUrl = computed(() => (target.value === 'profile' && props.profileUrl ? props.profileUrl : props.url))
const whatsappUrl = computed(() => whatsappLink(target.value, props.title, currentUrl.value))

const toast = useToast()
const { generateQrDataUrl } = useQrCode()
const { generate: generateStatusImage } = useStoreStatusImage()
const qrDataUrl = ref<string | null>(null)
const qrFailed = ref(false)
const copied = ref(false)
const busy = ref<'poster' | 'status' | null>(null)
const canNativeShare = canShare()

// El QR se regenera al cambiar entre tienda y perfil. Si se cambia rápido, solo
// se aplica el último resultado; un fallo deja un botón de reintento.
let qrRun = 0
async function buildQr() {
  const run = ++qrRun
  qrDataUrl.value = null
  qrFailed.value = false
  try {
    // 600 px: nítido al imprimir; el <img> lo reduce a la vista previa.
    const data = await generateQrDataUrl(currentUrl.value, { width: 600 })
    if (run === qrRun) qrDataUrl.value = data
  } catch {
    if (run === qrRun) qrFailed.value = true
  }
}
watch(currentUrl, buildQr)
onMounted(buildQr)

// En la web descarga el archivo; en la APK abre la hoja de compartir (el
// WebView no descarga). 'cancelled' = cerró la hoja sin elegir: sin aviso.
async function saveFile(href: string, name: string): Promise<boolean> {
  const outcome = await saveDataUrl(href, name, { title: props.title })
  return outcome !== 'cancelled'
}

async function downloadQr() {
  if (!qrDataUrl.value) return
  try {
    if (await saveFile(qrDataUrl.value, shareFileName('qr', props.title, target.value))) {
      toast.success(isNativeApp() ? 'QR listo' : 'QR descargado')
    }
  } catch {
    toast.error('No pudimos guardar el QR', 'Inténtalo de nuevo.')
  }
}

// Cartel A4 con el QR grande: se abre el diálogo de impresión sin salir de la
// página (iframe oculto). Si el navegador no deja imprimir, se descarga la imagen.
async function printPoster() {
  if (!qrDataUrl.value || busy.value) return
  busy.value = 'poster'
  try {
    const poster = await renderPoster({
      title: props.title ?? 'Mi tienda',
      url: currentUrl.value,
      qrDataUrl: qrDataUrl.value,
      brand: props.brand,
      headline: target.value === 'profile' ? 'Conóceme en WorkPlace' : 'Haz tu pedido aquí',
    })
    // El WebView de la APK no imprime desde un iframe: ahí se entrega la imagen
    // para guardarla o mandarla a imprimir desde el teléfono.
    if (isNativeApp()) {
      if (await saveFile(poster, shareFileName('cartel', props.title, target.value))) {
        toast.info('Cartel listo', 'Guárdalo o envíalo a quien te lo imprima.')
      }
      return
    }
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;'
    frame.srcdoc = `<!doctype html><html><head><title>Cartel</title><style>@page{size:A4;margin:0}html,body{margin:0}img{display:block;width:100%}</style></head><body><img src="${poster}" alt=""></body></html>`
    const printed = await new Promise<boolean>((resolve) => {
      frame.onload = () => {
        const w = frame.contentWindow
        if (!w) return resolve(false)
        const img = w.document.querySelector('img')
        const go = () => {
          try {
            w.focus()
            w.print()
            resolve(true)
          } catch {
            resolve(false)
          }
        }
        if (img && !img.complete) img.onload = go
        else go()
      }
      document.body.appendChild(frame)
    })
    // Dar tiempo al diálogo antes de quitar el iframe.
    setTimeout(() => frame.remove(), 60_000)
    if (!printed) {
      await saveFile(poster, shareFileName('cartel', props.title, target.value))
      toast.info('Cartel descargado', 'No pudimos abrir la impresión: imprímelo desde tus descargas.')
    }
  } catch {
    toast.error('No pudimos preparar el cartel', 'Inténtalo de nuevo.')
  } finally {
    busy.value = null
  }
}

async function downloadStatusImage() {
  if (!props.highlights?.length || busy.value) return
  busy.value = 'status'
  try {
    const dataUrl = await generateStatusImage({
      title: props.title ?? 'Mi tienda',
      url: currentUrl.value,
      highlights: props.highlights,
    })
    await saveFile(dataUrl, shareFileName('estado', props.title, target.value))
  } catch {
    toast.error('No pudimos preparar la imagen', 'Inténtalo de nuevo.')
  } finally {
    busy.value = null
  }
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(currentUrl.value)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch {
    // Sin permiso de portapapeles: el enlace queda visible para copiarlo a mano.
    toast.info('Copia el enlace a mano', currentUrl.value)
  }
}

async function nativeShare() {
  // 'cancelled' (cerró la hoja) no es un error: sin aviso.
  await shareLink({ title: props.title, url: currentUrl.value })
}
</script>
