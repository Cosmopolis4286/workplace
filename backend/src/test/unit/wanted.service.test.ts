import {
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import {
  WANTED_OPEN_PER_USER,
  WantedService,
} from '../../domains/commerce-core/catalog/wanted.service';
import { wantedKeywords } from '../../domains/commerce-core/catalog/wanted.util';

function build() {
  const prisma: any = {
    wantedPost: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn((a: any) => Promise.resolve({ id: 'p1', ...a.data })),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
    wantedResponse: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn((a: any) => Promise.resolve({ id: 'r1', ...a.data })),
    },
    user: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ municipality: 'Casacoima', parish: 'El Triunfo' }),
    },
    commerce: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ userId: 'seller1', name: 'Bodega Luz' }]),
      findUnique: jest.fn().mockResolvedValue({
        name: 'Bodega Luz',
        slug: 'bodega-luz',
        userId: 'seller1',
        municipality: 'Casacoima',
        parish: 'El Triunfo',
      }),
    },
  };
  const resolver: any = { resolve: jest.fn().mockResolvedValue('c1') };
  const notifications: any = {
    createForUser: jest.fn().mockResolvedValue({}),
  };
  return {
    service: new WantedService(prisma, resolver, notifications),
    prisma,
    notifications,
  };
}

describe('wantedKeywords', () => {
  it('quita palabras vacías, acentos y repetidas', () => {
    expect(
      wantedKeywords('Necesito un cilindro de gas para la cocina')
    ).toEqual(['cilindro', 'cocina']);
    expect(wantedKeywords('Reparación reparacion de neveras')).toEqual([
      'reparacion',
      'neveras',
    ]);
    expect(wantedKeywords('a y o')).toEqual([]);
  });
});

describe('WantedService', () => {
  it('publica con el municipio del perfil y avisa a comercios con productos parecidos', async () => {
    const { service, prisma, notifications } = build();
    const res = await service.create('buyer', {
      text: 'Cilindro de gas 10 kg',
    });
    expect(res.data).toMatchObject({
      municipality: 'Casacoima',
      parish: 'El Triunfo',
    });
    const where = prisma.commerce.findMany.mock.calls[0][0].where;
    expect(where.municipality).toEqual({
      equals: 'Casacoima',
      mode: 'insensitive',
    });
    expect(where.userId).toEqual({ not: 'buyer' });
    expect(where.products.some.OR[0].name.contains).toBe('cilindro');
    expect(notifications.createForUser).toHaveBeenCalledWith(
      'seller1',
      expect.objectContaining({
        type: 'ACTIVITY',
        message: 'Cilindro de gas 10 kg',
      })
    );
  });

  it('exige municipio y limita las búsquedas abiertas', async () => {
    const { service, prisma } = build();
    prisma.user.findUnique.mockResolvedValue({
      municipality: null,
      parish: null,
    });
    await expect(
      service.create('buyer', { text: 'Cilindro de gas' })
    ).rejects.toBeInstanceOf(ConflictException);

    prisma.wantedPost.count.mockResolvedValue(WANTED_OPEN_PER_USER);
    await expect(
      service.create('buyer', {
        text: 'Cilindro de gas',
        municipality: 'Casacoima',
      })
    ).rejects.toBeInstanceOf(HttpException);
    expect(prisma.wantedPost.create).not.toHaveBeenCalled();
  });

  it('solo el dueño cierra su búsqueda', async () => {
    const { service, prisma } = build();
    prisma.wantedPost.findUnique.mockResolvedValue({ userId: 'other' });
    await expect(service.close('buyer', 'p1')).rejects.toBeInstanceOf(
      ForbiddenException
    );
    prisma.wantedPost.findUnique.mockResolvedValue(null);
    await expect(service.close('buyer', 'p1')).rejects.toBeInstanceOf(
      NotFoundException
    );
  });

  it('el feed muestra primero la misma parroquia y marca lo ya respondido', async () => {
    const { service, prisma } = build();
    prisma.wantedPost.findMany.mockResolvedValue([
      {
        id: 'a',
        text: 'x',
        parish: 'Sierra Imataca',
        createdAt: new Date(),
        responses: [],
      },
      {
        id: 'b',
        text: 'y',
        parish: 'El Triunfo',
        createdAt: new Date(),
        responses: [{ id: 'r' }],
      },
    ]);
    const res = await service.feed('seller1');
    expect(res.data.map((r: any) => r.id)).toEqual(['b', 'a']);
    expect(res.data[0].responded).toBe(true);
    const where = prisma.wantedPost.findMany.mock.calls[0][0].where;
    expect(where.userId).toEqual({ not: 'seller1' });
  });

  it('responder avisa al comprador con el enlace a la tienda, una sola vez', async () => {
    const { service, prisma, notifications } = build();
    prisma.wantedPost.findUnique.mockResolvedValue({
      id: 'p1',
      userId: 'buyer',
      text: 'Cilindro',
      status: 'OPEN',
      expiresAt: new Date(Date.now() + 86400000),
    });
    await service.respond('seller1', 'p1', 'Tengo 5, $12');
    expect(notifications.createForUser).toHaveBeenCalledWith(
      'buyer',
      expect.objectContaining({
        link: '/loja/bodega-luz',
        message: 'Tengo 5, $12',
      })
    );
    prisma.wantedResponse.findUnique.mockResolvedValue({ id: 'r1' });
    await expect(service.respond('seller1', 'p1')).rejects.toBeInstanceOf(
      ConflictException
    );
  });

  it('no se responde una búsqueda cerrada, vencida o propia', async () => {
    const { service, prisma } = build();
    prisma.wantedPost.findUnique.mockResolvedValue({
      id: 'p1',
      userId: 'buyer',
      text: 'x',
      status: 'CLOSED',
      expiresAt: new Date(Date.now() + 86400000),
    });
    await expect(service.respond('seller1', 'p1')).rejects.toBeInstanceOf(
      NotFoundException
    );
    prisma.wantedPost.findUnique.mockResolvedValue({
      id: 'p1',
      userId: 'seller1',
      text: 'x',
      status: 'OPEN',
      expiresAt: new Date(Date.now() + 86400000),
    });
    await expect(service.respond('seller1', 'p1')).rejects.toBeInstanceOf(
      ForbiddenException
    );
  });
});
