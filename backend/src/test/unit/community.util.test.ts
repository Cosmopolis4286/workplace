import {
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
});
