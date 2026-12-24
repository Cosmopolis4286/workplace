/** Anchos que el backend sabe generar (ver THUMB_WIDTHS en image-thumbnail.util). */
export type ThumbWidth = 96 | 160 | 320 | 640 | 960

/**
 * `?w=` pide una miniatura WebP a /uploads (solo jpg/png/webp; un GIF o un
 * archivo corrupto vuelve como original). Se omite si el path ya trae query.
 */
/**
 * Igual que `thumbQuery`, pero para una URL ya resuelta (absoluta o relativa). Solo toca
 * las de `/uploads/` (jpg/png/webp) sin query; cualquier otra se devuelve igual.
 */
export function withThumb(url: string | null | undefined, width: ThumbWidth): string | undefined {
  if (!url) return undefined
  const i = url.indexOf('/uploads/')
  if (i < 0 || url.includes('?') || url.includes('#') || url.startsWith('data:') || url.startsWith('blob:')) return url
  if (!/\.(jpe?g|png|webp)$/i.test(url)) return url
  return `${url}?w=${width}`
}

export function thumbQuery(path: string, width?: ThumbWidth): string {
  if (!width || !path.startsWith('/uploads/') || path.includes('?')) return ''
  if (!/\.(jpe?g|png|webp)$/i.test(path)) return ''
  return `?w=${width}`
}
