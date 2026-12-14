import { ForbiddenException } from '@nestjs/common';
import {
  assertGuestPage,
  clampSearch,
  GUEST_MAX_PAGE,
  MAX_SEARCH_LENGTH,
} from '../../../common/utils/guest-limits.util';

describe('guest-limits', () => {
  it('permite a invitados las primeras páginas', () => {
    expect(() => assertGuestPage(undefined, 1)).not.toThrow();
    expect(() => assertGuestPage(null, GUEST_MAX_PAGE)).not.toThrow();
    expect(() => assertGuestPage(undefined, undefined)).not.toThrow();
  });

  it('bloquea a invitados más allá del tope', () => {
    expect(() => assertGuestPage(undefined, GUEST_MAX_PAGE + 1)).toThrow(
      ForbiddenException
    );
    expect(() =>
      assertGuestPage(undefined, String(GUEST_MAX_PAGE + 1))
    ).toThrow(ForbiddenException);
  });

  it('no limita a usuarios con sesión', () => {
    expect(() => assertGuestPage({ id: 'u1' }, 500)).not.toThrow();
  });

  it('recorta y normaliza el texto de búsqueda', () => {
    expect(clampSearch('  harina  ')).toBe('harina');
    expect(clampSearch('a'.repeat(500))).toHaveLength(MAX_SEARCH_LENGTH);
    expect(clampSearch('   ')).toBeUndefined();
    expect(clampSearch(42)).toBeUndefined();
  });
});
