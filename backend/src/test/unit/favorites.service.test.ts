import { BadRequestException } from '@nestjs/common';
import {
  FavoritesService,
  MAX_FAVORITES,
} from '../../domains/commerce-core/catalog/favorites.service';

function setup(opts: { stored?: string[]; visible?: string[] } = {}) {
  const stored = [...(opts.stored ?? [])];
  const visible = new Set(opts.visible ?? ['p1', 'p2', 'p3']);
  const prisma: any = {
    productFavorite: {
      findMany: jest
        .fn()
        .mockImplementation(() =>
          Promise.resolve(stored.map((productId) => ({ productId })))
        ),
      findUnique: jest
        .fn()
        .mockImplementation(({ where }) =>
          Promise.resolve(
            stored.includes(where.userId_productId.productId)
              ? { id: 'x' }
              : null
          )
        ),
      count: jest.fn().mockImplementation(() => Promise.resolve(stored.length)),
      upsert: jest.fn().mockImplementation(({ create }) => {
        if (!stored.includes(create.productId))
          stored.unshift(create.productId);
        return Promise.resolve({});
      }),
      createMany: jest.fn().mockImplementation(({ data }) => {
        for (const d of data) {
          if (!stored.includes(d.productId)) stored.unshift(d.productId);
        }
        return Promise.resolve({ count: data.length });
      }),
      deleteMany: jest.fn().mockImplementation(({ where }) => {
        const i = stored.indexOf(where.productId);
        if (i >= 0) stored.splice(i, 1);
        return Promise.resolve({ count: i >= 0 ? 1 : 0 });
      }),
    },
  };
  const catalog: any = {
    findPublicByIds: jest
      .fn()
      .mockImplementation((ids: string[]) =>
        Promise.resolve(ids.filter((i) => visible.has(i)).map((id) => ({ id })))
      ),
  };
  return {
    service: new FavoritesService(prisma, catalog),
    prisma,
    catalog,
    stored,
  };
}

describe('FavoritesService', () => {
  it('lista solo los productos que siguen siendo públicos y dice cuántos ya no están', async () => {
    const { service, catalog } = setup({
      stored: ['p1', 'gone', 'p2'],
      visible: ['p1', 'p2'],
    });
    const res = await service.list('u1');
    expect(res.data).toEqual([{ id: 'p1' }, { id: 'p2' }]);
    expect(res.ids).toEqual(['p1', 'gone', 'p2']);
    expect(res.unavailable).toBe(1);
    // se consulta con el visitante para aplicar la regla de tienda pública
    expect(catalog.findPublicByIds).toHaveBeenCalledWith(
      ['p1', 'gone', 'p2'],
      'u1'
    );
  });

  it('sin favoritos no consulta el catálogo', async () => {
    const { service, catalog } = setup();
    expect(await service.list('u1')).toEqual({
      data: [],
      ids: [],
      unavailable: 0,
    });
    expect(catalog.findPublicByIds).not.toHaveBeenCalled();
  });

  it('solo se guarda un producto público', async () => {
    const { service, prisma } = setup({ visible: ['p1'] });
    await expect(service.add('u1', 'oculto')).rejects.toThrow(
      BadRequestException
    );
    expect(prisma.productFavorite.upsert).not.toHaveBeenCalled();
  });

  it('guardar dos veces el mismo producto no duplica', async () => {
    const { service, stored } = setup();
    expect(await service.add('u1', 'p1')).toEqual({ ok: true, added: true });
    expect(await service.add('u1', 'p1')).toEqual({ ok: true, added: false });
    expect(stored).toEqual(['p1']);
  });

  it('respeta el tope por persona', async () => {
    const full = Array.from({ length: MAX_FAVORITES }, (_, i) => `f${i}`);
    const { service, prisma } = setup({ stored: full });
    await expect(service.add('u1', 'p1')).rejects.toThrow(/hasta 200/);
    expect(prisma.productFavorite.upsert).not.toHaveBeenCalled();
  });

  it('quitar es idempotente y solo toca los de esa persona', async () => {
    const { service, prisma } = setup({ stored: ['p1'] });
    await service.remove('u1', 'p1');
    await service.remove('u1', 'p1');
    expect(prisma.productFavorite.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'u1', productId: 'p1' },
    });
  });

  describe('sync (favoritos del navegador → cuenta)', () => {
    it('junta lo local con lo de la cuenta sin duplicar', async () => {
      const { service } = setup({ stored: ['p1'] });
      const res = await service.sync('u1', ['p1', 'p2', 'p2', 'p3']);
      expect(new Set(res.ids)).toEqual(new Set(['p1', 'p2', 'p3']));
      expect(res.ids).toHaveLength(3);
    });

    it('ignora ids que no existen o no son públicos', async () => {
      const { service, prisma } = setup({ visible: ['p1'] });
      const res = await service.sync('u1', ['p1', 'inventado', 'oculto']);
      expect(res.ids).toEqual(['p1']);
      expect(prisma.productFavorite.createMany).toHaveBeenCalledWith({
        data: [{ userId: 'u1', productId: 'p1' }],
        skipDuplicates: true,
      });
    });

    it('no pasa del tope aunque llegue una lista grande', async () => {
      const stored = Array.from(
        { length: MAX_FAVORITES - 1 },
        (_, i) => `f${i}`
      );
      const { service, prisma } = setup({
        stored,
        visible: ['p1', 'p2', 'p3'],
      });
      await service.sync('u1', ['p1', 'p2', 'p3']);
      const data = prisma.productFavorite.createMany.mock.calls[0][0].data;
      expect(data).toHaveLength(1); // solo cabía uno
    });

    it('sin nada nuevo no escribe', async () => {
      const { service, prisma, catalog } = setup({ stored: ['p1'] });
      await service.sync('u1', ['p1']);
      expect(catalog.findPublicByIds).not.toHaveBeenCalled();
      expect(prisma.productFavorite.createMany).not.toHaveBeenCalled();
    });
  });
});
