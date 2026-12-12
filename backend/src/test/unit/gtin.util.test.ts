import {
  canonicalGtin,
  gtinVariants,
  normalizeGtin,
} from '../../common/utils/gtin.util';

describe('gtin.util', () => {
  it('acepta códigos con dígito verificador correcto', () => {
    expect(normalizeGtin('4006381333932')).toBe(null); // verificador malo
    expect(normalizeGtin('4006381333931')).toBe('4006381333931'); // EAN-13
    expect(normalizeGtin('036000291452')).toBe('036000291452'); // UPC-A
    expect(normalizeGtin('96385074')).toBe('96385074'); // EAN-8
  });

  it('tolera espacios y guiones', () => {
    expect(normalizeGtin(' 4006381-333931 ')).toBe('4006381333931');
  });

  it('rechaza largo raro, letras y vacío', () => {
    expect(normalizeGtin('12345')).toBe(null);
    expect(normalizeGtin('40063813339AB')).toBe(null);
    expect(normalizeGtin('')).toBe(null);
    expect(normalizeGtin(null)).toBe(null);
  });

  it('canonicalGtin iguala UPC-A y EAN-13 con cero delante', () => {
    expect(canonicalGtin('036000291452')).toBe('00036000291452');
    expect(canonicalGtin('0036000291452')).toBe('00036000291452');
  });

  it('gtinVariants da las formas guardables del mismo código', () => {
    expect(gtinVariants('036000291452')).toEqual([
      '036000291452',
      '0036000291452',
      '00036000291452',
    ]);
    expect(gtinVariants('4006381333931')).toEqual([
      '4006381333931',
      '04006381333931',
    ]);
    expect(gtinVariants('mal')).toEqual([]);
  });
});
