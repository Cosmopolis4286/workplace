import {
  buildReorderSuggestions,
  type PastOrderRow,
} from '../../domains/commerce-core/catalog/reorder-suggestions.util';

const order = (
  id: string,
  commerceId: string,
  day: number,
  extra: Partial<PastOrderRow> = {}
): PastOrderRow => ({
  id,
  commerceId,
  createdAt: new Date(Date.UTC(2026, 11, day)),
  status: 'CLOSED',
  items: [{ productName: `Producto ${id}`, quantity: 1 }],
  ...extra,
});

describe('buildReorderSuggestions', () => {
  it('deja una tarjeta por tienda con el último pedido', () => {
    const res = buildReorderSuggestions([
      order('nuevo', 'a', 20),
      order('viejo', 'a', 5),
      order('otra', 'b', 10),
    ]);
    expect(res.map((r) => r.commerceId)).toEqual(['a', 'b']);
    expect(res[0].orderId).toBe('nuevo');
    expect(res[0].ordersCount).toBe(2);
  });

  it('marca como favorita la tienda con varios pedidos y la pone primero', () => {
    const res = buildReorderSuggestions([
      order('1', 'reciente', 25),
      order('2', 'fiel', 10),
      order('3', 'fiel', 8),
    ]);
    expect(res.map((r) => [r.commerceId, r.favorite])).toEqual([
      ['fiel', true],
      ['reciente', false],
    ]);
  });

  it('ignora cancelados y pedidos sin productos', () => {
    const res = buildReorderSuggestions([
      order('c', 'a', 20, { status: 'CANCELLED' }),
      order('v', 'b', 18, { items: [] }),
      order('ok', 'a', 5),
    ]);
    expect(res).toHaveLength(1);
    expect(res[0].orderId).toBe('ok');
    expect(res[0].ordersCount).toBe(1);
    expect(res[0].favorite).toBe(false);
  });

  it('resume hasta 3 productos y cuenta el resto', () => {
    const items = ['a', 'b', 'c', 'd', 'e'].map((n) => ({
      productName: n,
      quantity: 1,
    }));
    const [s] = buildReorderSuggestions([order('x', 'a', 1, { items })]);
    expect(s.itemNames).toEqual(['a', 'b', 'c']);
    expect(s.moreItems).toBe(2);
  });

  it('respeta el límite', () => {
    const many = Array.from({ length: 10 }, (_, i) =>
      order(`o${i}`, `c${i}`, i + 1)
    );
    expect(buildReorderSuggestions(many, 4)).toHaveLength(4);
  });
});
