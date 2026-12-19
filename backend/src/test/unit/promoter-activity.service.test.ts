import { ConflictException, NotFoundException } from '@nestjs/common';
import { PromoterActivityService } from '../../domains/commerce-core/promoters/promoter-activity.service';

function build() {
  const prisma: any = {
    auditLog: { findMany: jest.fn(), findFirst: jest.fn() },
    promoterProfile: { findMany: jest.fn().mockResolvedValue([]) },
    product: { findFirst: jest.fn() },
  };
  const menu: any = {
    deleteProduct: jest.fn(),
    updateProduct: jest.fn(),
    updateStock: jest.fn(),
    toggleProductStatus: jest.fn(),
  };
  const audit: any = { log: jest.fn() };
  return {
    service: new PromoterActivityService(prisma, menu, audit),
    prisma,
    menu,
    audit,
  };
}

const log = (kind: string, before: any, after: any) => ({
  id: 'a1',
  summary: '[PROMOTER_ACTION] Cambio',
  createdAt: new Date(),
  details: {
    ownerId: 'owner1',
    promoterId: 'p1',
    commerceId: 'c1',
    kind,
    before,
    after,
  },
});
const product = (over: Record<string, unknown> = {}) => ({
  id: 'pr1',
  name: 'Harina',
  price: 3,
  stock: 30,
  status: 'AVAILABLE',
  categoryId: 'cat1',
  ...over,
});

describe('PromoterActivityService', () => {
  it('solo consulta lo del propio dueño y marca lo revertido', async () => {
    const { service, prisma } = build();
    prisma.auditLog.findMany
      .mockResolvedValueOnce([
        log('stock_updated', product({ stock: 10 }), product()),
      ])
      .mockResolvedValueOnce([{ details: { revertsId: 'a1' } }]);
    prisma.promoterProfile.findMany.mockResolvedValue([
      { id: 'p1', user: { firstName: 'Luis', lastName: 'Mora' } },
    ]);
    const [row] = await service.list('owner1');
    expect(prisma.auditLog.findMany.mock.calls[0][0].where.details).toEqual({
      path: ['ownerId'],
      equals: 'owner1',
    });
    expect(row).toMatchObject({
      promoterName: 'Luis Mora',
      reverted: true,
      revertible: false,
    });
    expect(row.summary).toBe('Cambio');
  });

  it('no deja revertir cambios de otro dueño ni inexistentes', async () => {
    const { service, prisma } = build();
    prisma.auditLog.findFirst.mockResolvedValue(null);
    await expect(service.revert('intruso', 'a1')).rejects.toBeInstanceOf(
      NotFoundException
    );
    expect(prisma.auditLog.findFirst.mock.calls[0][0].where.details).toEqual({
      path: ['ownerId'],
      equals: 'intruso',
    });
  });

  it('revierte el stock a lo que había antes y lo registra', async () => {
    const { service, prisma, menu, audit } = build();
    prisma.auditLog.findFirst
      .mockResolvedValueOnce(
        log('stock_updated', product({ stock: 10 }), product({ stock: 30 }))
      )
      .mockResolvedValueOnce(null);
    prisma.product.findFirst.mockResolvedValue(product({ stock: 30 }));
    await service.revert('owner1', 'a1');
    expect(menu.updateStock).toHaveBeenCalledWith('owner1', 'pr1', {
      type: 'set',
      quantity: 10,
    });
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'owner1',
        summary: expect.stringContaining('[PROMOTER_REVERTED]'),
        details: expect.objectContaining({
          revertsId: 'a1',
          ownerId: 'owner1',
        }),
      })
    );
  });

  it('si el producto cambió después (p. ej. ventas), no pisa y avisa', async () => {
    const { service, prisma, menu, audit } = build();
    prisma.auditLog.findFirst
      .mockResolvedValueOnce(
        log('stock_updated', product({ stock: 10 }), product({ stock: 30 }))
      )
      .mockResolvedValueOnce(null);
    prisma.product.findFirst.mockResolvedValue(product({ stock: 27 }));
    await expect(service.revert('owner1', 'a1')).rejects.toBeInstanceOf(
      ConflictException
    );
    expect(menu.updateStock).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('no deshace dos veces el mismo cambio', async () => {
    const { service, prisma, menu } = build();
    prisma.auditLog.findFirst
      .mockResolvedValueOnce(
        log('stock_updated', product({ stock: 10 }), product())
      )
      .mockResolvedValueOnce({ id: 'rev1' });
    await expect(service.revert('owner1', 'a1')).rejects.toThrow(
      'ya se deshizo'
    );
    expect(menu.updateStock).not.toHaveBeenCalled();
  });

  it('revierte solo los campos que el promotor cambió', async () => {
    const { service, prisma, menu } = build();
    prisma.auditLog.findFirst
      .mockResolvedValueOnce(
        log('product_updated', product({ price: 2.5 }), product({ price: 3 }))
      )
      .mockResolvedValueOnce(null);
    prisma.product.findFirst.mockResolvedValue(product({ price: 3 }));
    await service.revert('owner1', 'a1');
    expect(menu.updateProduct).toHaveBeenCalledWith('owner1', 'pr1', {
      price: 2.5,
    });
  });

  it('deshacer un producto creado lo elimina si no cambió', async () => {
    const { service, prisma, menu } = build();
    prisma.auditLog.findFirst
      .mockResolvedValueOnce(log('product_created', null, product()))
      .mockResolvedValueOnce(null);
    prisma.product.findFirst.mockResolvedValue(product());
    await service.revert('owner1', 'a1');
    expect(menu.deleteProduct).toHaveBeenCalledWith('owner1', 'pr1');
  });

  it('las categorías creadas no se revierten', async () => {
    const { service, prisma } = build();
    prisma.auditLog.findFirst.mockResolvedValueOnce(
      log('category_created', null, { id: 'cat1' })
    );
    await expect(service.revert('owner1', 'a1')).rejects.toBeInstanceOf(
      ConflictException
    );
  });
});
