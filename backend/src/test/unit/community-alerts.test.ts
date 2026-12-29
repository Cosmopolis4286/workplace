import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  COMMUNITY_ALERTS_PER_USER,
  CommunityAlertsService,
  alertTargets,
} from '../../domains/engagement/community/community-alerts.service';

const post = {
  id: 'p1',
  title: 'Necesito una bombona de gas de 10 kg',
  body: 'En El Triunfo, pago bien.',
  municipality: 'Casacoima',
  authorId: 'autor',
};

function build() {
  const prisma: any = {
    communityAlert: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn((a: any) =>
        Promise.resolve({ id: 'new', createdAt: new Date(), ...a.data })
      ),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };
  const notifications: any = { createForUser: jest.fn().mockResolvedValue({}) };
  return {
    service: new CommunityAlertsService(prisma, notifications),
    prisma,
    notifications,
  };
}
const flush = () => new Promise((r) => setImmediate(r));

describe('alertTargets', () => {
  it('coincide con todas las palabras en título o detalle, sin tildes, y avisa una vez por vecino', () => {
    const alerts = [
      { id: 'a1', userId: 'u1', query: 'bombona gas' },
      { id: 'a2', userId: 'u1', query: 'triunfo' },
      { id: 'a3', userId: 'u2', query: 'plomero' },
      { id: 'a4', userId: 'u3', query: 'TRIUNFO pago' },
    ];
    expect(alertTargets(alerts, post)).toEqual([
      { userId: 'u1', alertId: 'a1', query: 'bombona gas' },
      { userId: 'u3', alertId: 'a4', query: 'TRIUNFO pago' },
    ]);
    expect(alertTargets(alerts, post, 1)).toHaveLength(1);
  });
});

describe('CommunityAlertsService', () => {
  it('guarda la alerta normalizada con su zona', async () => {
    const { service, prisma } = build();
    await service.create('u1', '  Bombona  GAS ', ' Casacoima ');
    expect(prisma.communityAlert.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          userId: 'u1',
          municipality: 'Casacoima',
          parish: '',
          query: 'bombona gas',
        },
      })
    );
  });

  it('guarda la parroquia limpia y la usa para no duplicar', async () => {
    const { service, prisma } = build();
    await service.create('u1', 'gas', 'Casacoima', '  El   Triunfo ');
    expect(prisma.communityAlert.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId_municipality_parish_query: {
            userId: 'u1',
            municipality: 'Casacoima',
            parish: 'El Triunfo',
            query: 'gas',
          },
        },
      })
    );
    expect(prisma.communityAlert.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          userId: 'u1',
          municipality: 'Casacoima',
          parish: 'El Triunfo',
          query: 'gas',
        },
      })
    );
    await expect(
      service.create('u1', 'gas', 'Casacoima', 'x'.repeat(81))
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('una publicación con parroquia avisa a las del municipio y a las de esa parroquia', async () => {
    const { service, prisma } = build();
    prisma.communityAlert.findMany.mockResolvedValue([]);
    service.notifyNewPost({ ...post, parish: ' El Triunfo ' });
    await flush();
    expect(prisma.communityAlert.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { parish: '' },
            { parish: { equals: 'El Triunfo', mode: 'insensitive' } },
          ],
        }),
      })
    );
  });

  it('es idempotente y valida largo, zona y tope', async () => {
    const { service, prisma } = build();
    prisma.communityAlert.findUnique.mockResolvedValue({ id: 'ya' });
    expect((await service.create('u1', 'gas', 'Casacoima')).data.id).toBe('ya');
    expect(prisma.communityAlert.create).not.toHaveBeenCalled();

    prisma.communityAlert.findUnique.mockResolvedValue(null);
    await expect(
      service.create('u1', 'ab', 'Casacoima')
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.create('u1', 'gas', '  ')).rejects.toBeInstanceOf(
      BadRequestException
    );
    prisma.communityAlert.count.mockResolvedValue(COMMUNITY_ALERTS_PER_USER);
    await expect(
      service.create('u1', 'gas', 'Casacoima')
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('solo borra las propias', async () => {
    const { service, prisma } = build();
    await service.remove('u1', 'a1');
    expect(prisma.communityAlert.deleteMany).toHaveBeenCalledWith({
      where: { id: 'a1', userId: 'u1' },
    });
    prisma.communityAlert.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.remove('u2', 'a1')).rejects.toBeInstanceOf(
      NotFoundException
    );
  });

  it('avisa a quienes coinciden en la zona, sin avisar al autor, con enlace y marca de aviso', async () => {
    const { service, prisma, notifications } = build();
    prisma.communityAlert.findMany.mockResolvedValue([
      { id: 'a1', userId: 'u1', query: 'gas' },
      { id: 'a2', userId: 'u2', query: 'plomero' },
    ]);
    service.notifyNewPost(post);
    await flush();
    expect(prisma.communityAlert.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          municipality: { equals: 'Casacoima', mode: 'insensitive' },
          userId: { not: 'autor' },
          OR: [{ parish: '' }],
        },
      })
    );
    expect(notifications.createForUser).toHaveBeenCalledTimes(1);
    expect(notifications.createForUser).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({
        link: '/nexo/p1',
        metadata: { communityPostId: 'p1', communityAlertId: 'a1' },
      })
    );
    expect(prisma.communityAlert.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['a1'] } },
      data: { lastNotifiedAt: expect.any(Date) },
    });
  });

  it('un fallo al avisar no lanza', async () => {
    const { service, prisma } = build();
    prisma.communityAlert.findMany.mockRejectedValue(new Error('db caída'));
    expect(() => service.notifyNewPost(post)).not.toThrow();
    await flush();
  });
});
