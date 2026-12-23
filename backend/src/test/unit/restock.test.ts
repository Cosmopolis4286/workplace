import { Prisma } from '@prisma/client';
import { PurchasesService } from '../../domains/operations/purchases/purchases.service';
import {
  needsRestock,
  suggestRestockQty,
} from '../../domains/operations/purchases/restock.util';

describe('restock util', () => {
  it('la cantidad sugerida es entera aunque el stock tenga decimales', () => {
    // objetivo 10, hay 2,5 → faltan 7,5 → se pide 8 (las compras son enteras)
    expect(suggestRestockQty({ stock: 2.5, minStock: 5, maxStock: 100 })).toBe(
      8
    );
  });

  it('sugiere llevar el stock al doble del mínimo, sin pasar del máximo', () => {
    expect(suggestRestockQty({ stock: 2, minStock: 5, maxStock: 100 })).toBe(8);
    expect(suggestRestockQty({ stock: 0, minStock: 50, maxStock: 60 })).toBe(
      60
    );
  });

  it('nunca sugiere menos de 1 y tolera datos raros', () => {
    expect(suggestRestockQty({ stock: 9, minStock: 5, maxStock: 100 })).toBe(1);
    expect(suggestRestockQty({ stock: -3, minStock: 2, maxStock: 0 })).toBe(4);
  });

  it('solo hay que reponer con mínimo definido y stock en o bajo él', () => {
    expect(needsRestock({ stock: 5, minStock: 5 })).toBe(true);
    expect(needsRestock({ stock: 6, minStock: 5 })).toBe(false);
    expect(needsRestock({ stock: 0, minStock: 0 })).toBe(false);
  });
});

describe('PurchasesService.getRestockSuggestions', () => {
  const prisma: any = {
    product: { findMany: jest.fn() },
    purchase: { findMany: jest.fn() },
  };
  const service = new PurchasesService(
    prisma,
    {} as any,
    {} as any,
    {} as any,
    { t: jest.fn() } as any
  );

  beforeEach(() => jest.clearAllMocks());

  const prod = (id: string, stock: number, minStock = 5) => ({
    id,
    name: `P-${id}`,
    stock,
    minStock,
    maxStock: 100,
  });

  it('excluye packs, platos con receta y productos sin mínimo en la consulta', async () => {
    prisma.product.findMany.mockResolvedValue([]);
    await service.getRestockSuggestions('c1');
    const where = prisma.product.findMany.mock.calls[0][0].where;
    expect(where).toEqual({
      commerceId: 'c1',
      isBundle: false,
      recipeItems: { none: {} },
      minStock: { gt: 0 },
    });
  });

  it('sin productos bajos no consulta compras', async () => {
    prisma.product.findMany.mockResolvedValue([prod('a', 50)]);
    expect(await service.getRestockSuggestions('c1')).toEqual({ data: [] });
    expect(prisma.purchase.findMany).not.toHaveBeenCalled();
  });

  it('compara y devuelve lo realmente disponible: 3 con 0,5 vendido son 2,5', async () => {
    prisma.product.findMany.mockResolvedValue([
      { ...prod('a', 6, 5), stockFraction: new Prisma.Decimal('0.5') }, // 5,5: no necesita
      { ...prod('b', 6, 5), stockFraction: new Prisma.Decimal('1.000') }, // 5: en el mínimo
    ]);
    prisma.purchase.findMany.mockResolvedValue([]);
    const { data } = await service.getRestockSuggestions('c1');
    expect(data.map((d) => d.productId)).toEqual(['b']);
    expect(data[0].stock).toBe(5);
  });

  it('ordena por urgencia y adjunta la última compra de cada producto', async () => {
    prisma.product.findMany.mockResolvedValue([
      prod('a', 4), // 1 bajo el mínimo
      prod('b', 0), // 5 bajo el mínimo: más urgente
      prod('c', 30), // no necesita
    ]);
    prisma.purchase.findMany.mockResolvedValue([
      // Más reciente primero.
      {
        productId: 'b',
        supplierId: 's2',
        unitCost: new Prisma.Decimal('1.5'),
        currencyCode: 'USD',
        purchasedAt: new Date('2026-12-10T00:00:00Z'),
        supplier: { name: 'Distribuidora Sur', phone: '04141234567' },
      },
      {
        productId: 'b',
        supplierId: 's1',
        unitCost: new Prisma.Decimal('9'),
        currencyCode: 'USD',
        purchasedAt: new Date('2026-11-01T00:00:00Z'),
        supplier: { name: 'Viejo', phone: null },
      },
    ]);

    const { data } = await service.getRestockSuggestions('c1');
    expect(data.map((d) => d.productId)).toEqual(['b', 'a']);
    expect(data[0].suggestedQty).toBe(10);
    expect(data[0].lastPurchase).toMatchObject({
      supplierId: 's2',
      supplierName: 'Distribuidora Sur',
      supplierPhone: '04141234567',
      unitCost: 1.5,
      currencyCode: 'USD',
    });
    expect(data[1].lastPurchase).toBeNull();
    const pw = prisma.purchase.findMany.mock.calls[0][0].where;
    expect(pw).toEqual({ commerceId: 'c1', productId: { in: ['b', 'a'] } });
  });
});
