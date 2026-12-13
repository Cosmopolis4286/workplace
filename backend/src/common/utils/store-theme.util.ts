// Personalización de la tienda pública: valores permitidos. El color es una
// clave de paleta (el front la traduce a colores con buen contraste), nunca un
// valor libre.
export const STORE_BRAND_COLORS = [
  'red',
  'orange',
  'green',
  'teal',
  'blue',
  'indigo',
  'purple',
  'pink',
  'slate',
] as const;
export const STORE_CATALOG_LAYOUTS = ['grid', 'list', 'large'] as const;
export const STORE_CATALOG_GROUPINGS = ['filter', 'sections'] as const;
export const MAX_FEATURED_PRODUCTS = 6;
export const MAX_ANNOUNCEMENT_LENGTH = 140;

/** El aviso solo se muestra mientras no haya vencido. */
export function activeAnnouncement(
  announcement: string | null | undefined,
  endsAt: Date | null | undefined,
  now = new Date()
): string | null {
  const text = announcement?.trim();
  if (!text) return null;
  if (endsAt && endsAt.getTime() <= now.getTime()) return null;
  return text;
}
