import {
  PROOF_EXTENSIONS,
  isSafeProofName,
} from '../../domains/operations/delivery/delivery-proof.util';

describe('delivery-proof.util', () => {
  it('solo acepta nombres generados por nosotros (sin rutas)', () => {
    expect(isSafeProofName('1735000000000-123456789.jpg')).toBe(true);
    expect(isSafeProofName('1-2.webp')).toBe(true);
    for (const bad of [
      '../secreto.jpg',
      'a/b.jpg',
      '..\\x.png',
      'x.html',
      'x.gif',
      '',
      null,
      undefined,
    ]) {
      expect(isSafeProofName(bad as any)).toBe(false);
    }
  });

  it('solo imágenes jpeg/png/webp', () => {
    expect(Object.keys(PROOF_EXTENSIONS).sort()).toEqual([
      'image/jpeg',
      'image/png',
      'image/webp',
    ]);
  });
});
