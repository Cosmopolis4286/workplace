import { CommunityExpiryService } from '../../domains/engagement/community/community-expiry.service';

function build(opts: { enabled?: boolean; claimed?: boolean } = {}) {
  const { enabled = true, claimed = true } = opts;
  const prisma: any = {
    platformSetting: {
      findUnique: jest.fn().mockResolvedValue(enabled ? { value: true } : null),
    },
    communityCaptain: {
      findMany: jest.fn().mockResolvedValue([{ userId: 'cap1' }]),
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

  describe('«Se busca»', () => {
    const post = {
      id: 'p1',
      authorId: 'u1',
      title: 'Necesito plomero',
      municipality: 'Casacoima',
      parish: 'El Triunfo',
    };

    it('busca pedidos abiertos, vigentes, sin respuestas, de 48 h a 10 días', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findMany.mockResolvedValue([post]);
      const now = new Date('2026-12-29T13:00:00Z');
      await service.nudgeSeeking(now);
      const where = prisma.communityPost.findMany.mock.calls[0][0].where;
      expect(where.type).toBe('NEED');
      expect(where.status).toBe('OPEN');
      expect(where.comments).toEqual({ none: { hidden: false } });
      expect(where.createdAt.lte).toEqual(new Date('2026-12-27T13:00:00Z'));
      expect(where.createdAt.gt).toEqual(new Date('2026-12-19T13:00:00Z'));
    });

    it('avisa al autor y a los capitanes de la zona, una sola vez', async () => {
      const { service, prisma, notifications, redis } = build();
      prisma.communityPost.findMany.mockResolvedValue([post]);
      expect(await service.nudgeSeeking()).toBe(1);
      expect(redis.setNx).toHaveBeenCalledWith(
        'community:seeking-nudge:p1',
        expect.any(Number),
        '1'
      );
      expect(notifications.createForUser).toHaveBeenCalledWith(
        'u1',
        expect.objectContaining({
          title: 'Tu pedido sigue sin respuesta',
          link: '/nexo/p1',
        }),
        { telegram: true }
      );
      expect(notifications.createForUser).toHaveBeenCalledWith(
        'cap1',
        expect.objectContaining({ link: '/nexo/p1' })
      );
      const cap = prisma.communityCaptain.findMany.mock.calls[0][0].where;
      expect(cap).toMatchObject({
        municipality: 'Casacoima',
        parish: { in: ['', 'El Triunfo'] },
        userId: { not: 'u1' },
      });
    });

    it('si ya se avisó, no repite; si falla, libera el candado', async () => {
      const a = build({ claimed: false });
      a.prisma.communityPost.findMany.mockResolvedValue([post]);
      expect(await a.service.nudgeSeeking()).toBe(0);
      expect(a.notifications.createForUser).not.toHaveBeenCalled();

      const b = build();
      b.prisma.communityPost.findMany.mockResolvedValue([post]);
      b.notifications.createForUser.mockRejectedValueOnce(new Error('caído'));
      expect(await b.service.nudgeSeeking()).toBe(0);
      expect(b.redis.del).toHaveBeenCalledWith('community:seeking-nudge:p1');
    });

    it('con Nexo apagado no hace nada', async () => {
      const { service, prisma } = build({ enabled: false });
      expect(await service.nudgeSeeking()).toBe(0);
      expect(prisma.communityPost.findMany).not.toHaveBeenCalled();
    });
  });
});
