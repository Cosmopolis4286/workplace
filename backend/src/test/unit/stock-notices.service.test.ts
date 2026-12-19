import { HttpException, NotFoundException } from '@nestjs/common';
import {
  STOCK_NOTICES_PER_DAY,
  STOCK_NOTICE_MAX_RECIPIENTS,
  StockNoticesService,
} from '../../domains/commerce-core/catalog/stock-notices.service';

function build(followers = 3) {
  const prisma: any = {
    commerce: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'c1',
        name: 'Bodega Luz',
        slug: 'bodega-luz',
        userId: 'owner',
      }),
    },
    stockNotice: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn((a: any) => Promise.resolve({ id: 'n1', ...a.data })),
      findMany: jest.fn().mockResolvedValue([]),
    },
    follow: {
      findMany: jest
        .fn()
        .mockResolvedValue(
          Array.from({ length: followers }, (_, i) => ({ followerId: `f${i}` }))
        ),
      count: jest.fn().mockResolvedValue(followers),
    },
  };
  const resolver: any = { resolve: jest.fn().mockResolvedValue('c1') };
  const notifications: any = {
    createForUser: jest.fn().mockResolvedValue({}),
  };
  return {
    service: new StockNoticesService(prisma, resolver, notifications),
    prisma,
    notifications,
  };
}

describe('StockNoticesService', () => {
  it('avisa a cada seguidor del dueño con el enlace a la tienda', async () => {
    const { service, prisma, notifications } = build(3);
    const res = await service.create('u1', 'Llegaron cilindros de gas');
    expect(prisma.follow.findMany.mock.calls[0][0].where).toEqual({
      followingId: 'owner',
    });
    expect(notifications.createForUser).toHaveBeenCalledTimes(3);
    const [uid, dto] = notifications.createForUser.mock.calls[0];
    expect(uid).toBe('f0');
    expect(dto).toMatchObject({
      type: 'ACTIVITY',
      title: '📣 Bodega Luz',
      message: 'Llegaron cilindros de gas',
      link: '/loja/bodega-luz',
    });
    expect(res.data).toMatchObject({ commerceId: 'c1', notified: 3 });
  });

  it('limita los seguidores avisados por aviso', async () => {
    const { service, prisma } = build(0);
    await service.create('u1', 'Hay pollo');
    expect(prisma.follow.findMany.mock.calls[0][0].take).toBe(
      STOCK_NOTICE_MAX_RECIPIENTS
    );
  });

  it('rechaza pasar del tope diario sin avisar a nadie', async () => {
    const { service, prisma, notifications } = build(3);
    prisma.stockNotice.count.mockResolvedValue(STOCK_NOTICES_PER_DAY);
    await expect(service.create('u1', 'Hay pollo')).rejects.toBeInstanceOf(
      HttpException
    );
    expect(notifications.createForUser).not.toHaveBeenCalled();
    expect(prisma.stockNotice.create).not.toHaveBeenCalled();
  });

  it('un aviso que falla para un seguidor no cancela los demás', async () => {
    const { service, notifications } = build(3);
    notifications.createForUser
      .mockRejectedValueOnce(new Error('push caído'))
      .mockResolvedValue({});
    const res = await service.create('u1', 'Hay pollo');
    expect(res.data.notified).toBe(2);
  });

  it('comercio inexistente → 404', async () => {
    const { service, prisma } = build();
    prisma.commerce.findUnique.mockResolvedValue(null);
    await expect(service.create('u1', 'Hay pollo')).rejects.toBeInstanceOf(
      NotFoundException
    );
  });

  it('listMine devuelve avisos y cantidad de seguidores', async () => {
    const { service } = build(7);
    const res = await service.listMine('u1');
    expect(res.meta).toEqual({ followers: 7, perDay: STOCK_NOTICES_PER_DAY });
  });
});
