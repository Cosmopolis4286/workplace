import { ForbiddenException } from '@nestjs/common';

/**
 * Los listados públicos (productos, servicios, empleos) se pueden ver sin
 * sesión, pero un visitante anónimo solo recorre las primeras páginas: lo
 * normal es refinar la búsqueda, y paginar a fondo sin cuenta es la forma
 * típica de extraer todo el catálogo (nombres, comercios, zonas).
 * Con sesión no hay tope: la cuenta es identificable y tiene sus propios límites.
 */
export const GUEST_MAX_PAGE = 5;

/** Tope de caracteres de un texto de búsqueda (evita cargas absurdas). */
export const MAX_SEARCH_LENGTH = 100;

export function assertGuestPage(
  user: { id?: string } | null | undefined,
  page: unknown
): void {
  if (user?.id) return;
  const n = Number(page);
  if (Number.isFinite(n) && n > GUEST_MAX_PAGE) {
    throw new ForbiddenException({
      message: 'Inicia sesión o crea una cuenta para ver más resultados',
      errorCode: 'LOGIN_REQUIRED_FOR_MORE_RESULTS',
      maxGuestPage: GUEST_MAX_PAGE,
    });
  }
}

export function clampSearch(search: unknown): string | undefined {
  if (typeof search !== 'string') return undefined;
  const trimmed = search.trim().slice(0, MAX_SEARCH_LENGTH);
  return trimmed || undefined;
}
