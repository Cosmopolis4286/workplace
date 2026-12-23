import { moveStock } from '../../domains/operations/orders/move-stock.util';

// Una venta entera que deja el stock en 0 descarta la fracción vieja: si no,
// al reponer 10 quedarían disponibles 9,5 en vez de 10.
describe('moveStock y la parte vendida de la unidad en curso', () => {
  const make = (after: {
    stock: number;
    stockFraction: string;
    status?: string;
  }) => {
    const tx: any = {
      product: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'p1', isBundle: false, bundleItems: [], recipeItems: [] },
          ]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUnique: jest.fn().mockResolvedValue({
          name: 'Queso',
          minStock: 2,
          status: 'AVAILABLE',
          ...after,
        }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    return tx;
  };

  it('stock en 0 con fracción pendiente: la fracción vuelve a 0 y queda agotado', async () => {
    const tx = make({ stock: 0, stockFraction: '0.500' });
    const low = await moveStock(
      tx,
      'c1',
      [{ productId: 'p1', quantity: 1 }],
      -1
    );
    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { stockFraction: 0 },
    });
    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { status: 'OUT_OF_STOCK' },
    });
    expect(low).toEqual([{ name: 'Queso', stock: 0 }]);
  });

  it('con unidades todavía en stock conserva la fracción', async () => {
    const tx = make({ stock: 3, stockFraction: '0.500' });
    await moveStock(tx, 'c1', [{ productId: 'p1', quantity: 1 }], -1);
    expect(tx.product.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: { stockFraction: 0 } })
    );
  });

  it('stock en 0 sin fracción pendiente no hace escrituras de más', async () => {
    const tx = make({ stock: 0, stockFraction: '0' });
    await moveStock(tx, 'c1', [{ productId: 'p1', quantity: 1 }], -1);
    expect(tx.product.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: { stockFraction: 0 } })
    );
  });
});
