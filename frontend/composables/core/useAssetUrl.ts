import { useRuntimeConfig } from 'nuxt/app'
import { thumbQuery, type ThumbWidth } from '~/utils/assetThumb'
import { saverThumbWidth } from '~/utils/dataSaver'
import { useDataSaver } from '~/composables/core/useDataSaver'

/**
 * 🔧 Utilidad centralizada para construir URLs de assets (avatars, uploads, etc.)
 * 
 * El apiUrl incluye `/api` al final, pero los assets se sirven desde la raíz.
 * Esta función remueve `/api` antes de concatenar el path del asset.
 * 
 * @example
 * const { getAssetUrl } = useAssetUrl()
 * const avatarUrl = getAssetUrl(user.avatar) // '/uploads/avatars/xxx.png' → 'http://localhost:3001/uploads/avatars/xxx.png'
 */
export function useAssetUrl() {
  const config = useRuntimeConfig()
  const apiUrl = config.public.apiUrl as string
  const { enabled: dataSaver } = useDataSaver()

  /**
   * Construye la URL completa de un asset
   * @param path - Path relativo del asset (ej: '/uploads/avatars/xxx.png') o URL absoluta
   * @param opts.width - Ancho de miniatura (solo /uploads jpg/png/webp)
   * @param opts.original - Con el modo ahorro de datos activo, las fotos se piden
   *   en miniatura aunque no pidan ancho. `original: true` lo evita (enlaces para
   *   ver la foto completa, metadatos para compartir).
   * @returns URL completa del asset o null si no hay path
   */
  function getAssetUrl(path: string | null | undefined, opts?: { width?: ThumbWidth; original?: boolean }): string | null {
    if (!path) return null
    // Si ya es URL absoluta, devolverla tal cual
    if (path.startsWith('http')) return path
    // Remover /api del apiUrl y concatenar el path
    const baseUrl = apiUrl.replace(/\/api$/, '')
    const width = dataSaver.value && !opts?.original ? saverThumbWidth(opts?.width) : opts?.width
    return `${baseUrl}${path}${thumbQuery(path, width)}`
  }

  return {
    getAssetUrl,
    baseUrl: apiUrl.replace(/\/api$/, ''),
  }
}

export default useAssetUrl
