import { CommunityPostType } from '@prisma/client';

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

export function expiryFor(type: CommunityPostType, from = new Date()): Date {
  return new Date(from.getTime() + POST_TTL_DAYS[type] * DAY_MS);
}

/** Minúsculas, sin tildes y con espacios simples, para comparar texto. */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Temas que no son de la red: política y religión. La lista es corta a
// propósito (palabras que casi solo aparecen en esos temas): una coincidencia
// NO borra la publicación, la deja en revisión hasta que alguien la apruebe.
const POLITICS = [
  'maduro',
  'chavez',
  'chavismo',
  'chavista',
  'psuv',
  'oposicion',
  'opositor',
  'elecciones',
  'candidato',
  'candidata',
  'dictadura',
  'dictador',
  'revolucion',
  'socialismo',
  'comunismo',
  'fascista',
  'guaido',
  'machado',
  'capriles',
  'diosdado',
  'cne',
  'partido politico',
  'votar por',
  'voto por',
];
const RELIGION = [
  'biblia',
  'iglesia',
  'pastor',
  'pastores',
  'evangelio',
  'evangelico',
  'evangelica',
  'catolico',
  'catolica',
  'sermon',
  'oracion',
  'orar',
  'profeta',
  'culto',
  'misa',
  'santeria',
  'brujeria',
  'jehova',
  'cristianismo',
  'ateo',
  'ateos',
  'islam',
  'rosario',
];

function containsAny(haystack: string, terms: string[]): string | null {
  const padded = ` ${haystack} `;
  for (const t of terms) if (padded.includes(` ${t} `)) return t;
  return null;
}

/**
 * Motivo por el que un texto debe revisarse antes de mostrarse (o null si
 * puede publicarse). Es un filtro grueso: los falsos positivos solo cuestan una
 * revisión; los falsos negativos los cubren los reportes.
 */
export function reviewReasonFor(text: string): string | null {
  if (/https?:\/\/|www\.|\bwa\.me\b|\bt\.me\b|\.(com|net|org)\b/i.test(text))
    return 'contiene un enlace';
  const norm = normalizeText(text);
  if (containsAny(norm, POLITICS)) return 'posible tema político';
  if (containsAny(norm, RELIGION)) return 'posible tema religioso';
  return null;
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
