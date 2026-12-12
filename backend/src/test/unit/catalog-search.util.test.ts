import {
  foldText,
  orderForSearch,
  rankByRelevance,
  relevanceScore,
  searchTokens,
} from '../../domains/commerce-core/catalog/catalog-search.util';

describe('catalog-search.util', () => {
  it('foldText quita acentos y pasa a minúsculas', () => {
    expect(foldText('Café Ñandú')).toBe('cafe nandu');
  });

  it('searchTokens separa palabras, sin repetir y con tope', () => {
    expect(searchTokens('  arepa   queso ')).toEqual(['arepa', 'queso']);
    expect(searchTokens('Café cafe')).toEqual(['Café']);
    expect(searchTokens('a b c d e f g h')).toHaveLength(6);
    expect(searchTokens('   ')).toEqual([]);
  });

  it('el nombre pesa más que la descripción', () => {
    const inName = relevanceScore({ name: 'Arepa de queso' }, ['arepa']);
    const inDescription = relevanceScore(
      { name: 'Desayuno', description: 'incluye arepa' },
      ['arepa']
    );
    expect(inName).toBeGreaterThan(inDescription);
  });

  it('empezar una palabra pesa más que solo contenerla', () => {
    const starts = relevanceScore({ name: 'Cachapa' }, ['cach']);
    const contains = relevanceScore({ name: 'Zacachapa' }, ['cach']);
    expect(starts).toBeGreaterThan(contains);
  });

  it('compara sin acentos', () => {
    expect(relevanceScore({ name: 'Café negro' }, ['cafe'])).toBeGreaterThan(0);
  });

  it('rankByRelevance: relevancia, luego más vendido, luego más nuevo', () => {
    const items = [
      { id: 'desc', name: 'Desayuno', description: 'con arepa' },
      { id: 'old', name: 'Arepa', salesCount: 1, createdAt: '2026-01-01' },
      { id: 'best', name: 'Arepa', salesCount: 9, createdAt: '2025-01-01' },
      { id: 'new', name: 'Arepa', salesCount: 1, createdAt: '2026-06-01' },
    ];
    expect(rankByRelevance(items, ['arepa']).map((i) => i.id)).toEqual([
      'best',
      'new',
      'old',
      'desc',
    ]);
  });
});

describe('orderForSearch', () => {
  const item = (id: string, commerceId: string, openNow?: boolean | null) => ({
    id,
    commerceId,
    openNow,
  });
  const ids = (list: { id: string }[]) => list.map((i) => i.id);

  it('los comercios cerrados van después de los abiertos, sin perder el orden', () => {
    const out = orderForSearch(
      [
        item('a', 's1', false),
        item('b', 's2', true),
        item('c', 's3', null),
        item('d', 's4', false),
      ],
      10
    );
    expect(ids(out)).toEqual(['b', 'c', 'a', 'd']);
  });

  it('una tienda no ocupa más de 3 lugares por página y lo demás se aplaza', () => {
    const list = [
      ...[1, 2, 3, 4, 5].map((n) => item(`a${n}`, 'A')),
      item('b1', 'B'),
      item('c1', 'C'),
    ];
    const out = orderForSearch(list, 5);
    // primera página: 3 de A + B + C; los de A restantes después
    expect(ids(out).slice(0, 5)).toEqual(['a1', 'a2', 'a3', 'b1', 'c1']);
    expect(ids(out).slice(5)).toEqual(['a4', 'a5']);
    expect(out).toHaveLength(list.length);
  });

  it('si solo hay una tienda, el tope es blando y las páginas siguen llenas', () => {
    const list = [1, 2, 3, 4, 5, 6, 7].map((n) => item(`a${n}`, 'A'));
    expect(ids(orderForSearch(list, 5))).toEqual(ids(list));
  });

  it('no pierde ni duplica elementos y es determinista', () => {
    const list = Array.from({ length: 40 }, (_, i) =>
      item(`p${i}`, `s${i % 4}`, i % 7 === 0 ? false : null)
    );
    const a = orderForSearch(list, 8);
    const b = orderForSearch(list, 8);
    expect(ids(a)).toEqual(ids(b));
    expect(new Set(ids(a)).size).toBe(list.length);
    expect(a).toHaveLength(list.length);
  });

  it('productos sin comercio conocido no se limitan', () => {
    const list = [1, 2, 3, 4].map((n) => item(`x${n}`, ''));
    expect(ids(orderForSearch(list, 4))).toEqual(['x1', 'x2', 'x3', 'x4']);
  });
});
