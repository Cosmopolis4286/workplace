import { ForbiddenException } from '@nestjs/common';
import { PromoterCatalogService } from '../../domains/commerce-core/promoters/promoter-catalog.service';

function build() {
  const prisma: any = { product: { findFirst: jest.fn() } };
  const menu: any = {
    getCategories: jest.fn().mockResolvedValue([]),
    getProducts: jest.fn().mockResolvedValue({ data: [] }),
    createCategory: jest.fn().mockResolvedValue({ id: 'cat1' }),
    createProduct: jest.fn(),
    updateProduct: jest.fn(),
    updateStock: jest.fn(),
    toggleProductStatus: jest.fn(),
  };
  const promoters: any = {
    assertActiveLink: jest
      .fn()
      .mockResolvedValue({ promoterId: 'p1', linkId: 'l1', ownerId: 'owner1' }),
    recordAction: jest.fn(),
  };
  const service = new PromoterCatalogService(prisma, menu, promoters);
  return { service, prisma, menu, promoters };
}

const meta = { ip: '1.2.3.4', userAgent: 'jest' };
const product = (over: Record<string, unknown> = {}) => ({
  id: 'pr1',
  name: 'Harina',
  price: 3,
  stock: 10,
  status: 'AVAILABLE',
  categoryId: 'cat1',
  extra: 'no se audita',
  ...over,
});

describe('PromoterCatalogService', () => {
  it('sin vínculo vigente no toca el catálogo ni deja registro', async () => {
    const { service, menu, promoters } = build();
    promoters.assertActiveLink.mockRejectedValue(new ForbiddenException());
    await expect(
      service.createProduct('u-prom', 'c1', { name: 'x' } as any, meta)
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.overview('u-prom', 'c1', {})).rejects.toBeInstanceOf(
      ForbiddenException
    );
    expect(menu.createProduct).not.toHaveBeenCalled();
    expect(menu.getProducts).not.toHaveBeenCalled();
    expect(promoters.recordAction).not.toHaveBeenCalled();
  });

  it('opera siempre con el dueño del vínculo, nunca con el promotor', async () => {
    const { service, menu } = build();
    menu.createProduct.mockResolvedValue(product());
    await service.createProduct(
      'u-prom',
      'c1',
      { name: 'Harina' } as any,
      meta
    );
    expect(menu.createProduct).toHaveBeenCalledWith(
      'owner1',
      expect.anything()
    );
    await service.overview('u-prom', 'c1', {});
    expect(menu.getProducts).toHaveBeenCalledWith('owner1', {});
  });

  it('al crear registra la acción con el después, el promotor y el dueño', async () => {
    const { service, menu, promoters } = build();
    menu.createProduct.mockResolvedValue(product());
    await service.createProduct(
      'u-prom',
      'c1',
      { name: 'Harina' } as any,
      meta
    );
    expect(promoters.recordAction).toHaveBeenCalledWith(
      expect.objectContaining({
        promoterUserId: 'u-prom',
        promoterId: 'p1',
        linkId: 'l1',
        commerceId: 'c1',
        ownerId: 'owner1',
        action: 'CREATE',
        kind: 'product_created',
        ip: '1.2.3.4',
        after: {
          id: 'pr1',
          name: 'Harina',
          price: 3,
          stock: 10,
          status: 'AVAILABLE',
          categoryId: 'cat1',
        },
      })
    );
  });

  it('al editar y ajustar stock guarda antes y después', async () => {
    const { service, prisma, menu, promoters } = build();
    prisma.product.findFirst.mockResolvedValue({
      id: 'pr1',
      stock: 10,
      price: 3,
    });
    menu.updateStock.mockResolvedValue(product({ stock: 25 }));
    await service.updateStock(
      'u-prom',
      'c1',
      'pr1',
      { type: 'set', quantity: 25 } as any,
      meta
    );
    const call = promoters.recordAction.mock.calls[0][0];
    expect(call.before).toEqual({ id: 'pr1', stock: 10, price: 3 });
    expect(call.after.stock).toBe(25);
    expect(prisma.product.findFirst.mock.calls[0][0].where).toEqual({
      id: 'pr1',
      commerceId: 'c1',
    });

    menu.updateProduct.mockResolvedValue(product({ price: 4 }));
    await service.updateProduct(
      'u-prom',
      'c1',
      'pr1',
      { price: 4 } as any,
      meta
    );
    menu.toggleProductStatus.mockResolvedValue(
      product({ status: 'UNAVAILABLE' })
    );
    await service.toggleStatus('u-prom', 'c1', 'pr1', meta);
    expect(promoters.recordAction).toHaveBeenCalledTimes(3);
  });

  it('si MenuService falla (p. ej. límite del plan) no registra una acción que no ocurrió', async () => {
    const { service, menu, promoters } = build();
    menu.createProduct.mockRejectedValue(new ForbiddenException('límite'));
    await expect(
      service.createProduct('u-prom', 'c1', { name: 'x' } as any, meta)
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(promoters.recordAction).not.toHaveBeenCalled();
  });
});
