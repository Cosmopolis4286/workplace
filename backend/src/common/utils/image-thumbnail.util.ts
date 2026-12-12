import { promises as fs } from 'fs';
import { createHash } from 'crypto';
import { extname, join, resolve, sep } from 'path';
import sharp from 'sharp';

/**
 * Miniaturas bajo demanda de /uploads: `/uploads/posts/x.jpg?w=320` devuelve la
 * imagen reducida a 320 px de ancho en WebP. Las listas (feed, catálogo,
 * avatares) pedían la foto original (hasta 10 MB) para pintarla a 100 px.
 *
 * - Solo anchos de una lista cerrada: evita llenar el disco con un tamaño
 *   distinto por petición.
 * - Solo jpg/png/webp (un GIF animado perdería la animación).
 * - La ruta se resuelve contra la raíz de uploads y no puede salir de ella.
 * - El resultado se cachea en disco; la ruta del original incluye su fecha de
 *   modificación, así que reemplazar el archivo invalida la miniatura.
 */

export const THUMB_WIDTHS = [96, 160, 320, 640, 960] as const;
const THUMBABLE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const MAX_INPUT_PIXELS = 50_000_000; // ~7000×7000: corta bombas de descompresión

export function parseThumbWidth(raw: unknown): number | null {
  if (typeof raw !== 'string' || !/^\d{2,4}$/.test(raw)) return null;
  const width = Number(raw);
  return (THUMB_WIDTHS as readonly number[]).includes(width) ? width : null;
}

/** Ruta absoluta de un archivo dentro de `root`, o null si no es una imagen válida. */
export function resolveUploadImage(
  root: string,
  urlPath: string
): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  if (!THUMBABLE_EXTENSIONS.has(extname(decoded).toLowerCase())) return null;
  const base = resolve(root);
  const full = resolve(
    base,
    '.' + (decoded.startsWith('/') ? '' : '/') + decoded
  );
  return full.startsWith(base + sep) ? full : null;
}

const inFlight = new Map<string, Promise<string>>();

/**
 * Devuelve la ruta de la miniatura en caché, generándola si hace falta.
 * Lanza si el original no existe o no es una imagen decodificable.
 */
export async function getThumbnailPath(
  source: string,
  cacheRoot: string,
  width: number
): Promise<string> {
  const stat = await fs.stat(source);
  if (!stat.isFile()) throw new Error('not a file');
  const key = createHash('sha1')
    .update(`${source}|${stat.mtimeMs}|${stat.size}|${width}`)
    .digest('hex');
  const target = join(cacheRoot, String(width), `${key}.webp`);

  try {
    await fs.access(target);
    return target;
  } catch {
    // no está en caché
  }

  let job = inFlight.get(target);
  if (!job) {
    job = (async () => {
      await fs.mkdir(join(cacheRoot, String(width)), { recursive: true });
      const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
      try {
        await sharp(source, { limitInputPixels: MAX_INPUT_PIXELS })
          .rotate() // respeta la orientación EXIF
          .resize({ width, withoutEnlargement: true })
          .webp({ quality: 78 })
          .toFile(tmp);
        await fs.rename(tmp, target);
      } catch (err) {
        await fs.unlink(tmp).catch(() => undefined);
        throw err;
      }
      return target;
    })().finally(() => inFlight.delete(target));
    inFlight.set(target, job);
  }
  return job;
}
