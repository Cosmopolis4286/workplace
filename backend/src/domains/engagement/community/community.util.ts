import { existsSync } from 'fs';
import { unlink } from 'fs/promises';
import { join } from 'path';
import { CommunityPostType } from '@prisma/client';
import {
  normalizeText,
  politicsOrReligionIn,
  profanityIn,
} from '../../../common/utils/content-screen.util';

export const POSTS_PER_DAY = 5;
export const COMMENTS_PER_DAY = 20;
/** Reportes distintos que mandan una publicación o comentario a revisión. */
export const REPORTS_TO_REVIEW = 3;
export const FEED_PAGE = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

export const POST_TYPES = Object.values(CommunityPostType);

/** Días que una publicación sigue visible antes de vencer (sin que nadie la cierre). */
export const POST_TTL_DAYS: Record<CommunityPostType, number> = {
  NEED: 14,
  OFFER: 14,
  SELL: 30,
  NOTICE: 7,
  LOST_FOUND: 30,
  RECOMMEND: 90,
};

/** Un pedido abierto que lleva este tiempo sin ninguna respuesta pasa a «Se busca». */
export const SEEKING_AFTER_HOURS = 48;
/** Después de esto ya no se insiste (el pedido está por vencer o quedó olvidado). */
export const SEEKING_MAX_DAYS = 10;

/** ¿Es un «Se busca»? Derivado: pedido abierto, sin respuestas, de más de 48 h. */
export function isSeeking(
  p: {
    type: CommunityPostType;
    status: string;
    createdAt: Date;
    commentCount?: number;
  },
  now = new Date()
): boolean {
  return (
    p.type === CommunityPostType.NEED &&
    p.status === 'OPEN' &&
    (p.commentCount ?? 0) === 0 &&
    now.getTime() - p.createdAt.getTime() >= SEEKING_AFTER_HOURS * 3_600_000
  );
}

/** Tipos donde tiene sentido «yo también» (a mí también me pasa o lo necesito). */
export const INTEREST_TYPES: CommunityPostType[] = [
  CommunityPostType.NEED,
  CommunityPostType.NOTICE,
];

/** Al autor se le avisa solo al llegar a estas cantidades, para no llenarlo de notificaciones. */
export const INTEREST_MILESTONES = [1, 5, 10, 25, 50];

/** Se puede renovar cuando faltan ≤3 días para que venza, o hasta 14 días después de vencida. */
export const RENEW_BEFORE_DAYS = 3;
export const RENEW_GRACE_DAYS = 14;

export function renewableNow(expiresAt: Date, now = new Date()): boolean {
  const left = expiresAt.getTime() - now.getTime();
  return (
    left <= RENEW_BEFORE_DAYS * DAY_MS && left >= -RENEW_GRACE_DAYS * DAY_MS
  );
}

/** Tipos a los que se recuerda que están por vencer (un aviso o una recomendación no necesitan «¿sigue vigente?»). */
export const EXPIRY_REMINDER_TYPES: CommunityPostType[] = [
  CommunityPostType.NEED,
  CommunityPostType.OFFER,
  CommunityPostType.SELL,
  CommunityPostType.LOST_FOUND,
];

export function expiryFor(type: CommunityPostType, from = new Date()): Date {
  return new Date(from.getTime() + POST_TTL_DAYS[type] * DAY_MS);
}

export { normalizeText };

/**
 * Motivo por el que un texto debe revisarse antes de mostrarse (o null si
 * puede publicarse): enlaces, groserías, política o religión. Es un filtro grueso: los falsos positivos solo cuestan una
 * revisión; los falsos negativos los cubren los reportes.
 */
export function reviewReasonFor(text: string): string | null {
  if (/https?:\/\/|www\.|\bwa\.me\b|\bt\.me\b|\.(com|net|org)\b/i.test(text))
    return 'contiene un enlace';
  if (profanityIn(text)) return 'posible lenguaje inapropiado';
  return politicsOrReligionIn(text);
}

/** Número para wa.me (solo dígitos, con 58 si es local venezolano) o null. */
export function waNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let d = phone.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = `58${d.slice(1)}`;
  else if (d.length === 10 && d.startsWith('4')) d = `58${d}`;
  return d.length >= 11 && d.length <= 15 ? d : null;
}

/** Solo el primer nombre: la red es de vecinos, no expone apellidos. */
export function publicName(firstName: string | null | undefined): string {
  const n = (firstName ?? '').trim().split(/\s+/)[0];
  return n || 'Vecino';
}

// ── Fotos ───────────────────────────────────────────────────────────────────

export const MAX_POST_PHOTOS = 3;

/**
 * Solo se aceptan fotos que subió nuestro propio endpoint (nombre aleatorio
 * bajo /uploads/community): nunca URLs externas, que expondrían el navegador de
 * quien ve la publicación a un sitio ajeno.
 */
export const COMMUNITY_PHOTO_PATTERN =
  /^\/uploads\/community\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function communityPhotoFilePath(url: string): string | null {
  if (!COMMUNITY_PHOTO_PATTERN.test(url) || url.includes('..')) return null;
  return join(
    process.cwd(),
    'uploads',
    'community',
    url.slice('/uploads/community/'.length)
  );
}

/** Se queda con las URLs válidas, sin repetir y que existen en disco. */
export function existingCommunityPhotos(urls: readonly string[]): string[] {
  const out: string[] = [];
  for (const url of urls) {
    if (out.includes(url)) continue;
    const file = communityPhotoFilePath(url);
    if (file && existsSync(file)) out.push(url);
  }
  return out.slice(0, MAX_POST_PHOTOS);
}

/** Borra archivos de fotos que ya no se usan. Nunca lanza: es limpieza. */
export async function removeCommunityPhotos(urls: readonly string[]) {
  await Promise.all(
    urls.map(async (url) => {
      const file = communityPhotoFilePath(url);
      if (file) await unlink(file).catch(() => undefined);
    })
  );
}

// ── Vecino útil ─────────────────────────────────────────────────────────────

export const USEFUL_NEIGHBOR_MIN = 3;

/** HELPER: ya ayudó; USEFUL: ayudó varias veces. Sin ayudas no hay insignia. */
export function helpfulTier(count: number): 'HELPER' | 'USEFUL' | null {
  if (count >= USEFUL_NEIGHBOR_MIN) return 'USEFUL';
  return count >= 1 ? 'HELPER' : null;
}

// ── Capitanes de zona ───────────────────────────────────────────────────────

export interface Zone {
  municipality: string;
  /** Vacío = todo el municipio. */
  parish: string;
}

/** ¿Esta publicación cae dentro de alguna de las zonas del capitán? */
export function inCaptainZone(
  item: { municipality: string; parish: string | null },
  zones: readonly Zone[]
): boolean {
  return zones.some(
    (z) =>
      z.municipality === item.municipality &&
      (z.parish === '' || z.parish === (item.parish ?? ''))
  );
}

/** Mediana de una lista de números (0 si está vacía). */
export function median(values: readonly number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[mid]
    : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/** Enlace a VTP guardado en los ajustes: solo https sin credenciales, o null. */
export function safeVtpUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value || value.length > 200) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

/** Ventana en la que varias respuestas a lo mismo se avisan una sola vez por Telegram. */
export const REPLY_ALERT_WINDOW_MS = 10 * 60 * 1000;
export const MAX_THREAD_ALERTS = 10;

/** Recorta un texto para un aviso: una línea, con puntos suspensivos si no cabe. */
export function snippet(text: string, max = 80): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}
