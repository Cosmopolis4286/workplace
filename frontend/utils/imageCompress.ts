// Comprime una foto antes de subirla: en zonas con poca señal una foto de
// teléfono de 4 MB es lo que más se pierde. Pura donde se puede, para probarla.

/** Tamaño final que cabe en `max` px por el lado mayor, sin agrandar. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 }
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

const SMALL_ENOUGH = 250 * 1024

/**
 * JPEG de hasta `max` px y calidad `quality`. Si la foto ya es pequeña, o el
 * navegador no puede procesarla, se devuelve tal cual (el servidor la valida).
 */
export async function compressImage(file: File, max = 1280, quality = 0.78): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file
  try {
    const bitmap = await createImageBitmap(file)
    const { width, height } = fitWithin(bitmap.width, bitmap.height, max)
    if (file.size <= SMALL_ENOUGH && width === bitmap.width && height === bitmap.height) {
      bitmap.close?.()
      return file
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bitmap, 0, 0, width, height)
    bitmap.close?.()
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (!blob || blob.size >= file.size) return file
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch {
    return file
  }
}
