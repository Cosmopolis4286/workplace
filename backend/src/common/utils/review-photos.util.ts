import { existsSync } from 'fs';
import { unlink } from 'fs/promises';
import { join } from 'path';

/** Tope de fotos por reseña. */
export const MAX_REVIEW_PHOTOS = 3;

/**
 * Solo se aceptan fotos que subió nuestro propio endpoint (nombre aleatorio
 * bajo /uploads/reviews): nunca URLs externas, que expondrían el navegador de
 * quien ve la reseña a un sitio ajeno.
 */
export const REVIEW_PHOTO_PATTERN =
  /^\/uploads\/reviews\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

const ROOT = () => join(process.cwd(), 'uploads', 'reviews');

/** Ruta en disco de una foto de reseña; null si la URL no es válida. */
export function reviewPhotoFilePath(url: string): string | null {
  if (!REVIEW_PHOTO_PATTERN.test(url) || url.includes('..')) return null;
  return join(ROOT(), url.slice('/uploads/reviews/'.length));
}

/** Se queda con las URLs válidas, sin repetir y que existen en disco. */
export function existingReviewPhotos(urls: readonly string[]): string[] {
  const out: string[] = [];
  for (const url of urls) {
    if (out.includes(url)) continue;
    const file = reviewPhotoFilePath(url);
    if (file && existsSync(file)) out.push(url);
  }
  return out.slice(0, MAX_REVIEW_PHOTOS);
}

/** Borra archivos de fotos que ya no se usan. Nunca lanza: es limpieza. */
export async function removeReviewPhotos(urls: readonly string[]) {
  await Promise.all(
    urls.map(async (url) => {
      const file = reviewPhotoFilePath(url);
      if (file) await unlink(file).catch(() => undefined);
    })
  );
}
