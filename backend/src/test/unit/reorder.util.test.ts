import { planReorder } from '../../domains/commerce-core/catalog/reorder.util';

const item = (productId: string, quantity: number, unitPrice: any = 10) => ({
  productId,
  productName: `Producto ${productId}`,
  unitPrice,
  quantity,
});

describe('planReorder', () => {
  it('conserva las cantidades y usa el producto de hoy', () => {
    const plan = planReorder(
      [item('a', 2), item('b', 1)],
      [
        { id: 'a', price: 10 },
        { id: 'b', price: 10 },
      ]
    );
    expect(plan.items.map((i) => [i.product.id, i.quantity])).toEqual([
      ['a', 2],
      ['b', 1],
    ]);
    expect(plan.unavailable).toEqual([]);
    expect(plan.priceChanges).toEqual([]);
  });

  it('lo que ya no se vende va a «unavailable» con su nombre', () => {
    const plan = planReorder(
      [item('a', 1), item('b', 1)],
      [{ id: 'a', price: 10 }]
    );
    expect(plan.items).toHaveLength(1);
    expect(plan.unavailable).toEqual(['Producto b']);
  });

  it('detecta cambios de precio, también con Decimal/string, e ignora diferencias de redondeo', () => {
    const plan = planReorder(
      [
        item('a', 1, '10.00'),
        item('b', 1, { toString: () => '5.10' }),
        item('c', 1, 3),
      ],
      [
        { id: 'a', price: '12.50' },
        { id: 'b', price: 5.1 },
        { id: 'c', price: 3.001 },
      ]
    );
    expect(plan.priceChanges).toEqual([
      { name: 'Producto a', was: 10, now: 12.5 },
    ]);
  });

  it('un producto repetido en varias líneas se suma una sola vez y con tope de 99', () => {
    const plan = planReorder(
      [item('a', 60), item('a', 60)],
      [{ id: 'a', price: 10 }]
    );
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0].quantity).toBe(99);
  });

  it('un pedido vacío no devuelve nada', () => {
    expect(planReorder([], [])).toEqual({
      items: [],
      unavailable: [],
      priceChanges: [],
    });
  });
});
