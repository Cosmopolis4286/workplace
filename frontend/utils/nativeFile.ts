/**
 * Compartir y guardar archivos en la web Y dentro de la APK.
 *
 * El WebView de Android no soporta `navigator.share` ni las descargas con
 * `<a download>` (el clic no hace nada), así que dentro de la app se escribe el
 * archivo en la caché y se abre la hoja de compartir del sistema (WhatsApp,
 * Guardar en Archivos, Drive…). En el navegador se mantiene el comportamiento
 * de siempre.
 */
import { Capacitor } from '@capacitor/core'

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'unsupported'

/** Nombre seguro para un archivo: sin rutas ni caracteres que Android rechaza. */
export function safeFileName(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
  return (cleaned || 'archivo').slice(0, 120)
}

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform()
  } catch {
    return false
  }
}

/** base64 sin el prefijo `data:…;base64,` que pide Filesystem. */
export function dataUrlToBase64(dataUrl: string): string {
  const comma = dataUrl.indexOf(',')
  return comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error('No se pudo leer el archivo'))
    reader.onload = () => resolve(dataUrlToBase64(String(reader.result)))
    reader.readAsDataURL(blob)
  })
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:([^;,]+)?(;base64)?,/.exec(dataUrl)
  const mime = match?.[1] ?? 'application/octet-stream'
  const body = dataUrlToBase64(dataUrl)
  const bytes = atob(body)
  const out = new Uint8Array(bytes.length)
  for (let i = 0; i < bytes.length; i++) out[i] = bytes.charCodeAt(i)
  return new Blob([out], { type: mime })
}

function isCancel(err: unknown): boolean {
  const message = String((err as { message?: string })?.message ?? err ?? '')
  return /cancel|abort|dismiss/i.test(message) || (err as { name?: string })?.name === 'AbortError'
}

async function writeToCache(base64: string, filename: string): Promise<string> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  const result = await Filesystem.writeFile({
    path: safeFileName(filename),
    data: base64,
    directory: Directory.Cache,
  })
  return result.uri
}

/**
 * Entrega un archivo al usuario. En la app abre la hoja de compartir (desde
 * ahí puede guardarlo o mandarlo por WhatsApp); en el navegador lo descarga.
 * Devuelve 'cancelled' si cerró la hoja sin elegir nada.
 */
export async function saveBlob(
  blob: Blob,
  filename: string,
  options: { title?: string; text?: string } = {},
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const name = safeFileName(filename)
  if (isNativeApp()) {
    try {
      const uri = await writeToCache(await blobToBase64(blob), name)
      const { Share } = await import('@capacitor/share')
      await Share.share({
        title: options.title ?? name,
        text: options.text,
        files: [uri],
        dialogTitle: options.title ?? 'Guardar o compartir',
      })
      return 'shared'
    } catch (err) {
      if (isCancel(err)) return 'cancelled'
      throw err
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'downloaded'
}

/** Igual que saveBlob, para imágenes generadas en canvas (`data:image/png;base64,…`). */
export function saveDataUrl(dataUrl: string, filename: string, options: { title?: string; text?: string } = {}) {
  return saveBlob(dataUrlToBlob(dataUrl), filename, options)
}

/**
 * Comparte un enlace: hoja nativa en la app o en navegadores que la tienen;
 * si no, lo copia al portapapeles.
 */
export async function shareLink(payload: { title?: string; text?: string; url: string }): Promise<ShareOutcome> {
  try {
    if (isNativeApp()) {
      const { Share } = await import('@capacitor/share')
      await Share.share({ title: payload.title, text: payload.text, url: payload.url, dialogTitle: payload.title })
      return 'shared'
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({ title: payload.title, text: payload.text, url: payload.url })
      return 'shared'
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(payload.url)
      return 'copied'
    }
    return 'unsupported'
  } catch (err) {
    if (isCancel(err)) return 'cancelled'
    return 'unsupported'
  }
}

/** ¿Hay hoja de compartir (nativa o del navegador)? Para mostrar u ocultar el botón. */
export function canShare(): boolean {
  return isNativeApp() || (typeof navigator !== 'undefined' && typeof navigator.share === 'function')
}
