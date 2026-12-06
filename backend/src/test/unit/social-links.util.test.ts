import { BadRequestException } from '@nestjs/common';
import {
  normalizeSocialLink,
  normalizeSocialLinks,
} from '../../common/utils/social-links.util';

describe('normalizeSocialLink', () => {
  it('convierte un usuario en la URL https de la red', () => {
    expect(normalizeSocialLink('instagram', '@mitienda')).toBe(
      'https://instagram.com/mitienda'
    );
    expect(normalizeSocialLink('tiktok', 'mitienda')).toBe(
      'https://tiktok.com/@mitienda'
    );
    expect(normalizeSocialLink('facebook', 'mi.tienda')).toBe(
      'https://facebook.com/mi.tienda'
    );
  });

  it('acepta la URL de la propia red y la deja canónica', () => {
    expect(
      normalizeSocialLink('instagram', 'https://www.instagram.com/mitienda/')
    ).toBe('https://instagram.com/mitienda/');
    expect(normalizeSocialLink('facebook', 'm.facebook.com/mitienda')).toBe(
      'https://facebook.com/mitienda'
    );
  });

  it('WhatsApp: un número (con símbolos) o un enlace wa.me', () => {
    expect(normalizeSocialLink('whatsapp', '+58 414-123 4567')).toBe(
      'https://wa.me/584141234567'
    );
    expect(normalizeSocialLink('whatsapp', 'https://wa.me/584141234567')).toBe(
      'https://wa.me/584141234567'
    );
  });

  it('WhatsApp: un número local venezolano pasa a formato internacional', () => {
    expect(normalizeSocialLink('whatsapp', '0414-123-4567')).toBe(
      'https://wa.me/584141234567'
    );
  });

  it('vacío = sin enlace', () => {
    expect(normalizeSocialLink('instagram', '  ')).toBeNull();
    expect(normalizeSocialLink('instagram', undefined)).toBeNull();
  });

  it.each([
    ['instagram', 'javascript:alert(1)'],
    ['instagram', 'data:text/html;base64,AAAA'],
    ['instagram', 'https://evil.example/mitienda'],
    ['instagram', 'https://instagram.com.evil.example/x'],
    ['facebook', 'vbscript:msgbox(1)'],
    ['tiktok', '<script>alert(1)</script>'],
    ['whatsapp', 'javascript:alert(1)'],
    ['whatsapp', 'abc'],
  ] as const)('rechaza %s %s', (network, value) => {
    expect(() => normalizeSocialLink(network, value)).toThrow(
      BadRequestException
    );
  });
});

describe('normalizeSocialLinks', () => {
  it('conserva solo las redes con valor', () => {
    expect(
      normalizeSocialLinks({
        instagram: '@a',
        facebook: '',
        whatsapp: '04141234567',
      })
    ).toEqual({
      instagram: 'https://instagram.com/a',
      whatsapp: 'https://wa.me/584141234567',
    });
  });

  it('sin objeto, no toca lo guardado', () => {
    expect(normalizeSocialLinks(undefined)).toBeUndefined();
  });
});
