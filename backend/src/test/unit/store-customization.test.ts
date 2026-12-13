import { BadRequestException, ConflictException } from '@nestjs/common';
import { normalizeAnnouncement } from '../../domains/platform/settings/settings.service';
import { assertFeaturedRoom } from '../../domains/commerce-core/menu/menu.service';
import {
  activeAnnouncement,
  MAX_FEATURED_PRODUCTS,
  STORE_BRAND_COLORS,
} from '../../common/utils/store-theme.util';

describe('personalización de la tienda', () => {
  const now = new Date('2026-12-13T12:00:00Z');
  const future = '2026-12-20T12:00:00Z';

  describe('normalizeAnnouncement', () => {
    it('no toca nada si no se envía', () => {
      expect(normalizeAnnouncement(undefined, undefined, now)).toEqual({});
    });
    it('un texto vacío quita el aviso y su fecha', () => {
      expect(normalizeAnnouncement('   ', future, now)).toEqual({
        announcement: null,
        announcementEndsAt: null,
      });
      expect(normalizeAnnouncement(null, undefined, now)).toEqual({
        announcement: null,
        announcementEndsAt: null,
      });
    });
    it('guarda el texto recortado y la fecha futura', () => {
      expect(normalizeAnnouncement('  Envíos gratis ', future, now)).toEqual({
        announcement: 'Envíos gratis',
        announcementEndsAt: new Date(future),
      });
    });
    it('rechaza un fin pasado o inválido', () => {
      expect(() =>
        normalizeAnnouncement('Hola', '2026-12-01T00:00:00Z', now)
      ).toThrow(BadRequestException);
      expect(() => normalizeAnnouncement('Hola', 'basura', now)).toThrow(
        BadRequestException
      );
    });
    it('permite quitar solo la fecha', () => {
      expect(normalizeAnnouncement(undefined, null, now)).toEqual({
        announcementEndsAt: null,
      });
    });
  });

  describe('activeAnnouncement', () => {
    it('sin texto no hay aviso', () => {
      expect(activeAnnouncement(null, null, now)).toBeNull();
      expect(activeAnnouncement('  ', null, now)).toBeNull();
    });
    it('sin fin o con fin futuro se muestra', () => {
      expect(activeAnnouncement('Hola', null, now)).toBe('Hola');
      expect(activeAnnouncement('Hola', new Date(future), now)).toBe('Hola');
    });
    it('vencido ya no se muestra', () => {
      expect(
        activeAnnouncement('Hola', new Date('2026-12-13T11:59:00Z'), now)
      ).toBeNull();
    });
  });

  describe('destacados', () => {
    it('caben hasta el máximo y el siguiente se rechaza', () => {
      expect(() => assertFeaturedRoom(MAX_FEATURED_PRODUCTS - 1)).not.toThrow();
      expect(() => assertFeaturedRoom(MAX_FEATURED_PRODUCTS)).toThrow(
        ConflictException
      );
    });
  });

  it('la paleta incluye el rojo por defecto', () => {
    expect(STORE_BRAND_COLORS).toContain('red');
  });
});
