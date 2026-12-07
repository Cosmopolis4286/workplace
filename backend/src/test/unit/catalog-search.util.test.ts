import {
  foldText,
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
