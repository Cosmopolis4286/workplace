import { CommunityExpiryService } from '../../domains/engagement/community/community-expiry.service';

function build(opts: { enabled?: boolean; claimed?: boolean } = {}) {
  const { enabled = true, claimed = true } = opts;
  const prisma: any = {
    platformSetting: {
      findUnique: jest.fn().mockResolvedValue(enabled ? { value: true } : null),
    },
    communityPost: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'p1', authorId: 'u1', title: 'Necesito un electricista' },
        { id: 'p2', authorId: 'u2', title: 'Vendo bicicleta' },
      ]),
    },
  };
  const redis: any = {
    setNx: jest.fn().mockResolvedValue(claimed),
    del: jest.fn().mockResolvedValue(undefined),
  };
  const notifications: any = { createForUser: jest.fn().mockResolvedValue({}) };
  return {
    service: new CommunityExpiryService(prisma, redis, notifications),
    prisma,
    redis,
    notifications,
  };
}

describe('CommunityExpiryService', () => {
  it('avisa al autor de lo que vence en 24 horas, con enlace a la publicación', async () => {
    const { service, prisma, notifications } = build();
    expect(await service.remindExpiring()).toBe(2);
    const where = prisma.communityPost.findMany.mock.calls[0][0].where;
    expect(where.status).toBe('OPEN');
    expect(where.type.in).toEqual(['NEED', 'OFFER', 'SELL', 'LOST_FOUND']);
    expect(notifications.createForUser).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({
        link: '/nexo/p1',
        message: expect.stringContaining('Necesito un electricista'),
      })
    );
  });

  it('no repite el aviso si ya se mandó (candado por publicación)', async () => {
    const { service, notifications } = build({ claimed: false });
    expect(await service.remindExpiring()).toBe(0);
    expect(notifications.createForUser).not.toHaveBeenCalled();
  });

  it('con Nexo apagado no hace nada', async () => {
    const { service, prisma } = build({ enabled: false });
    expect(await service.remindExpiring()).toBe(0);
    expect(prisma.communityPost.findMany).not.toHaveBeenCalled();
  });

  it('si falla el aviso libera el candado para reintentar y sigue con las demás', async () => {
    const { service, notifications, redis } = build();
    notifications.createForUser.mockRejectedValueOnce(new Error('caído'));
    expect(await service.remindExpiring()).toBe(1);
    expect(redis.del).toHaveBeenCalledWith('community:expiry-reminder:p1');
  });
});
