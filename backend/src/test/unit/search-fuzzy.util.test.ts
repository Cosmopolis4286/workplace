import {
  correctToken,
  editDistance,
  synonymsOf,
  wordsOf,
} from '../../common/utils/search-fuzzy.util';

const vocab = new Map<string, number>([
  ['harina', 10],
  ['harinas', 1],
  ['queso', 8],
  ['arepa', 5],
  ['pan', 3],
  ['refresco', 2],
]);

describe('search-fuzzy.util', () => {
  it('editDistance cuenta la transposición como un solo error', () => {
    expect(editDistance('harina', 'hairna')).toBe(1);
    expect(editDistance('queso', 'quezo')).toBe(1);
    expect(editDistance('arepa', 'arepa')).toBe(0);
    expect(editDistance('', 'abc')).toBe(3);
  });

  it('correctToken corrige erratas hacia palabras reales del catálogo', () => {
    expect(correctToken('hrina', vocab)).toBe('harina');
    expect(correctToken('Quezo', vocab)).toBe('queso');
    expect(correctToken('harina', vocab)).toBeNull(); // ya existe
  });

  it('a igual distancia gana la palabra más usada', () => {
    expect(correctToken('harin', vocab)).toBe('harina');
  });

  it('no corrige palabras cortas ni lejanas ni con otra primera letra', () => {
    expect(correctToken('pam', vocab)).toBeNull();
    expect(correctToken('zzzzzz', vocab)).toBeNull();
    expect(correctToken('qarina', vocab)).toBeNull();
  });

  it('synonymsOf devuelve sinónimos sin acentos ni mayúsculas', () => {
    expect(synonymsOf('Gaseosa')).toEqual(['refresco', 'soda']);
    expect(synonymsOf('Café')).toContain('cafecito');
    expect(synonymsOf('xyz')).toEqual([]);
  });

  it('wordsOf separa palabras útiles', () => {
    expect(wordsOf('Harina de Maíz (PAN) 1kg')).toEqual([
      'harina',
      'maiz',
      'pan',
      '1kg',
    ]);
  });
});
