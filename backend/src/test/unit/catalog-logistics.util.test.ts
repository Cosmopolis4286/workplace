import {
  estimatedMinutes,
  sortByLogistics,
} from '../../domains/commerce-core/catalog/catalog-logistics.util';

const item = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  openNow: true as boolean | null,
  avgPrepTime: 20,
  avgDeliveryTime: 30,
  latitude: null as number | null,
  longitude: null as number | null,
  ...over,
});

describe('catalog-logistics.util', () => {
  it('estimatedMinutes suma preparación y entrega, con valores por defecto', () => {
    expect(
      estimatedMinutes(item('a', { avgPrepTime: 10, avgDeliveryTime: 15 }))
    ).toBe(25);
    expect(
      estimatedMinutes(item('a', { avgPrepTime: null, avgDeliveryTime: null }))
    ).toBe(50);
  });

  it('fastest: el más rápido primero y las tiendas cerradas al final', () => {
    const sorted = sortByLogistics(
      [
        item('lento', { avgPrepTime: 40 }),
        item('cerrado-rapido', { avgPrepTime: 1, openNow: false }),
        item('rapido', { avgPrepTime: 5 }),
      ],
      'fastest',
      null
    );
    expect(sorted.map((s) => s.id)).toEqual([
      'rapido',
      'lento',
      'cerrado-rapido',
    ]);
  });

  it('nearest: el más cerca primero y sin coordenadas al final de su grupo', () => {
    const from = { lat: 10.5, lng: -66.9 };
    const sorted = sortByLogistics(
      [
        item('sin-coords'),
        item('lejos', { latitude: 11.5, longitude: -66.9 }),
        item('cerca', { latitude: 10.51, longitude: -66.9 }),
      ],
      'nearest',
      from
    );
    expect(sorted.map((s) => s.id)).toEqual(['cerca', 'lejos', 'sin-coords']);
  });

  it('es determinista ante empates (por id)', () => {
    const a = sortByLogistics([item('b'), item('a')], 'fastest', null);
    expect(a.map((s) => s.id)).toEqual(['a', 'b']);
  });
});
