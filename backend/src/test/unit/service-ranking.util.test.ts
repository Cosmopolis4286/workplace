import {
  relevanceScore,
  smoothedRating,
} from '../../domains/commerce-core/services/service-ranking.util';
import { accentVariants } from '../../common/utils/search-tokens.util';

describe('relevanceScore', () => {
  const now = new Date('2026-12-14T00:00:00Z');
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

  it('una reseña de 5★ no supera a muchas de 4.8★', () => {
    const one = relevanceScore(
      { ratingAvg: 5, ratingCount: 1, completed: 1, createdAt: daysAgo(30) },
      now
    );
    const many = relevanceScore(
      {
        ratingAvg: 4.8,
        ratingCount: 40,
        completed: 30,
        createdAt: daysAgo(30),
      },
      now
    );
    expect(many).toBeGreaterThan(one);
  });

  it('un servicio nuevo sin reseñas ya no queda arriba de uno excelente', () => {
    const fresh = relevanceScore(
      { ratingAvg: null, ratingCount: 0, completed: 0, createdAt: daysAgo(0) },
      now
    );
    const proven = relevanceScore(
      {
        ratingAvg: 4.9,
        ratingCount: 25,
        completed: 20,
        createdAt: daysAgo(200),
      },
      now
    );
    expect(proven).toBeGreaterThan(fresh);
  });

  it('a igual calidad, el más reciente va primero', () => {
    const a = relevanceScore(
      { ratingAvg: 4.5, ratingCount: 10, completed: 5, createdAt: daysAgo(10) },
      now
    );
    const b = relevanceScore(
      {
        ratingAvg: 4.5,
        ratingCount: 10,
        completed: 5,
        createdAt: daysAgo(400),
      },
      now
    );
    expect(a).toBeGreaterThan(b);
  });

  it('sin reseñas usa el promedio previo', () => {
    expect(smoothedRating(null, 0)).toBe(4);
  });
});

describe('accentVariants', () => {
  it('encuentra "diseño" desde "diseno" y viceversa', () => {
    expect(accentVariants('diseno')).toContain('diseño');
    expect(accentVariants('diseño')).toContain('diseno');
  });
  it('cubre acentos comunes', () => {
    expect(accentVariants('reparacion')).toContain('reparación');
    expect(accentVariants('Electrico')).toEqual(
      expect.arrayContaining(['Electrico', 'electrico', 'eléctrico'])
    );
  });
  it('acota el número de variantes', () => {
    expect(accentVariants('administracionnacional').length).toBeLessThanOrEqual(
      24
    );
  });
});
