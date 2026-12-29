import {
  COMMUNITY_PHOTO_PATTERN,
  existingCommunityPhotos,
  helpfulTier,
  inCaptainZone,
  median,
  safeVtpUrl,
  snippet,
  expiryFor,
  publicName,
  reviewReasonFor,
  waNumber,
} from '../../domains/engagement/community/community.util';

describe('community.util', () => {
  describe('reviewReasonFor', () => {
    it('deja pasar texto de utilidad normal', () => {
      expect(
        reviewReasonFor('Necesito un electricista en El Triunfo')
      ).toBeNull();
      expect(reviewReasonFor('Regalo una silla en buen estado')).toBeNull();
      expect(reviewReasonFor('Perdí unas llaves cerca de la plaza')).toBeNull();
    });

    it('marca política y religión sin importar tildes o mayúsculas', () => {
      expect(reviewReasonFor('Vota por el CANDIDATO del PSUV')).toMatch(
        /polític/
      );
      expect(reviewReasonFor('Elecciones este domingo')).toMatch(/polític/);
      expect(reviewReasonFor('Culto en la IGLESIA el sábado')).toMatch(
        /religios/
      );
      expect(reviewReasonFor('Santería y brujería')).toMatch(/religios/);
    });

    it('no marca una palabra que solo contiene la raíz', () => {
      // «pastoreo» o «misal» no son «pastor» / «misa» como palabra completa.
      expect(reviewReasonFor('Vendo pastoreo de cabras')).toBeNull();
    });

    it('las groserías e insultos van a revisión, con o sin tildes y letras repetidas', () => {
      expect(reviewReasonFor('Vendo moto, el que no compre es un IDIOTA')).toBe(
        'posible lenguaje inapropiado'
      );
      expect(reviewReasonFor('qué puuuuta vaina')).toBe(
        'posible lenguaje inapropiado'
      );
      expect(reviewReasonFor('Eres un estúpido')).toMatch(/inapropiado/);
    });

    it('no marca palabras inocentes que se parecen', () => {
      expect(
        reviewReasonFor('Vendo cono de helado y una perra cachorro')
      ).toBeNull();
      expect(reviewReasonFor('Computadora usada, sin disputa')).toBeNull();
      expect(reviewReasonFor('Gracias a Dios llegó el gas')).toBeNull();
    });

    it('marca enlaces externos', () => {
      expect(reviewReasonFor('mira https://ejemplo.com')).toMatch(/enlace/);
      expect(reviewReasonFor('escríbeme a wa.me/58414')).toMatch(/enlace/);
      expect(reviewReasonFor('entra a www.tienda.net')).toMatch(/enlace/);
    });
  });

  describe('waNumber', () => {
    it('antepone 58 a los números locales', () => {
      expect(waNumber('0414-123 4567')).toBe('584141234567');
      expect(waNumber('4141234567')).toBe('584141234567');
      expect(waNumber('+58 414 123 4567')).toBe('584141234567');
    });

    it('devuelve null si no hay número usable', () => {
      expect(waNumber(null)).toBeNull();
      expect(waNumber('123')).toBeNull();
    });
  });

  it('publicName muestra solo el primer nombre', () => {
    expect(publicName('María José')).toBe('María');
    expect(publicName('')).toBe('Vecino');
    expect(publicName(null)).toBe('Vecino');
  });

  it('expiryFor usa vigencias distintas por tipo', () => {
    const from = new Date('2026-01-01T00:00:00Z');
    const notice = expiryFor('NOTICE', from).getTime() - from.getTime();
    const recommend = expiryFor('RECOMMEND', from).getTime() - from.getTime();
    expect(notice).toBe(7 * 86_400_000);
    expect(recommend).toBe(90 * 86_400_000);
  });

  it('helpfulTier: sin ayudas no hay insignia', () => {
    expect(helpfulTier(0)).toBeNull();
    expect(helpfulTier(1)).toBe('HELPER');
    expect(helpfulTier(2)).toBe('HELPER');
    expect(helpfulTier(3)).toBe('USEFUL');
  });

  describe('fotos', () => {
    it('solo acepta nombres bajo /uploads/community', () => {
      expect(COMMUNITY_PHOTO_PATTERN.test('/uploads/community/1-2.jpg')).toBe(
        true
      );
      expect(COMMUNITY_PHOTO_PATTERN.test('https://x.com/a.jpg')).toBe(false);
      expect(COMMUNITY_PHOTO_PATTERN.test('/uploads/reviews/a.jpg')).toBe(
        false
      );
      expect(COMMUNITY_PHOTO_PATTERN.test('/uploads/community/../x')).toBe(
        false
      );
    });

    it('descarta fotos que no existen en disco o son externas', () => {
      expect(
        existingCommunityPhotos([
          '/uploads/community/no-existe-xyz.jpg',
          'https://evil.test/a.jpg',
        ])
      ).toEqual([]);
    });
  });

  describe('capitanes de zona', () => {
    const zonas = [{ municipality: 'Casacoima', parish: '' }];
    it('un capitán de municipio cubre todas sus parroquias', () => {
      expect(
        inCaptainZone(
          { municipality: 'Casacoima', parish: 'El Triunfo' },
          zonas
        )
      ).toBe(true);
      expect(
        inCaptainZone({ municipality: 'Casacoima', parish: null }, zonas)
      ).toBe(true);
    });
    it('no cubre otro municipio', () => {
      expect(
        inCaptainZone({ municipality: 'Sucre', parish: 'El Triunfo' }, zonas)
      ).toBe(false);
    });
    it('un capitán de parroquia solo cubre esa parroquia', () => {
      const z = [{ municipality: 'Casacoima', parish: 'El Triunfo' }];
      expect(
        inCaptainZone({ municipality: 'Casacoima', parish: 'El Triunfo' }, z)
      ).toBe(true);
      expect(
        inCaptainZone({ municipality: 'Casacoima', parish: 'Otra' }, z)
      ).toBe(false);
      expect(
        inCaptainZone({ municipality: 'Casacoima', parish: null }, z)
      ).toBe(false);
    });
  });

  describe('median', () => {
    it('calcula la mediana de listas pares, impares y vacías', () => {
      expect(median([])).toBe(0);
      expect(median([5])).toBe(5);
      expect(median([10, 2, 7])).toBe(7);
      expect(median([2, 4, 6, 10])).toBe(5);
    });
  });

  describe('safeVtpUrl', () => {
    it('acepta https y rechaza lo demás', () => {
      expect(safeVtpUrl('https://vtp.example.com/app')).toBe(
        'https://vtp.example.com/app'
      );
      expect(safeVtpUrl('http://vtp.example.com')).toBeNull();
      expect(safeVtpUrl('javascript:alert(1)')).toBeNull();
      expect(safeVtpUrl('https://user:pass@vtp.example.com')).toBeNull();
      expect(safeVtpUrl('')).toBeNull();
      expect(safeVtpUrl(42)).toBeNull();
    });
  });

  describe('snippet', () => {
    it('deja una línea y recorta con puntos suspensivos', () => {
      expect(snippet('hola\n\n  mundo')).toBe('hola mundo');
      expect(snippet('a'.repeat(100), 10)).toBe('aaaaaaaaa…');
      expect(snippet('corto', 10)).toBe('corto');
    });
  });
});

import {
  EXPIRY_REMINDER_TYPES,
  renewableNow,
} from '../../domains/engagement/community/community.util';

describe('renovar publicaciones', () => {
  const now = new Date('2026-12-29T12:00:00Z');
  const inDays = (d: number) => new Date(now.getTime() + d * 86_400_000);

  it('se puede renovar cuando faltan 3 días o menos', () => {
    expect(renewableNow(inDays(3), now)).toBe(true);
    expect(renewableNow(inDays(1), now)).toBe(true);
    expect(renewableNow(inDays(3.01), now)).toBe(false);
    expect(renewableNow(inDays(10), now)).toBe(false);
  });

  it('y hasta 14 días después de vencida, no más', () => {
    expect(renewableNow(inDays(-1), now)).toBe(true);
    expect(renewableNow(inDays(-14), now)).toBe(true);
    expect(renewableNow(inDays(-14.1), now)).toBe(false);
  });

  it('el recordatorio es para lo que alguien espera resolver, no avisos ni recomendaciones', () => {
    expect(EXPIRY_REMINDER_TYPES).toEqual([
      'NEED',
      'OFFER',
      'SELL',
      'LOST_FOUND',
    ]);
  });
});
