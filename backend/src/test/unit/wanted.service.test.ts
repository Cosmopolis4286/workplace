import {
  BadRequestException,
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
    service: { findMany: jest.fn().mockResolvedValue([]) },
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
  const resolver: any = {
    resolve: jest.fn().mockResolvedValue('c1'),
    find: jest.fn().mockResolvedValue('c1'),
  };
  const notifications: any = {
    createForUser: jest.fn().mockResolvedValue({}),
  };
  return {
    service: new WantedService(prisma, resolver, notifications),
    prisma,
    notifications,
    resolver,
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

describe('WantedService — prestadores sin tienda', () => {
  const openPost = {
    id: 'p1',
    userId: 'buyer',
    text: 'Alguien que arregle neveras',
    status: 'OPEN',
    expiresAt: new Date(Date.now() + 86400000),
  };
  const services = [
    { id: 'sv-a', name: 'Pintura de casas', description: null, tags: [] },
    { id: 'sv-b', name: 'Reparación de neveras', description: null, tags: [] },
  ];

  function asProvider(withServices = services) {
    const t = build();
    t.resolver.find.mockResolvedValue(null);
    t.prisma.service.findMany.mockResolvedValue(withServices);
    t.prisma.user.findUnique.mockResolvedValue({
      firstName: 'Luis',
      municipality: 'Casacoima',
      parish: 'El Triunfo',
    });
    t.prisma.wantedPost.findUnique.mockResolvedValue(openPost);
    return t;
  }

  it('sin comercio ni servicio activo no puede ver ni responder', async () => {
    const t = asProvider([]);
    await expect(t.service.feed('x')).rejects.toBeInstanceOf(
      ForbiddenException
    );
    await expect(t.service.respond('x', 'p1')).rejects.toBeInstanceOf(
      ForbiddenException
    );
    expect(t.prisma.wantedResponse.create).not.toHaveBeenCalled();
  });

  it('el prestador ve las búsquedas de SU municipio con su propio estado de respuesta', async () => {
    const t = asProvider();
    t.prisma.wantedPost.findMany.mockResolvedValue([
      {
        id: 'a',
        text: 'x',
        parish: null,
        createdAt: new Date(),
        responses: [{ id: 'r' }],
      },
    ]);
    const res = await t.service.feed('prov1');
    const arg = t.prisma.wantedPost.findMany.mock.calls[0][0];
    expect(arg.where.municipality).toEqual({
      equals: 'Casacoima',
      mode: 'insensitive',
    });
    expect(arg.where.userId).toEqual({ not: 'prov1' });
    expect(arg.select.responses.where).toEqual({ providerId: 'prov1' });
    expect(res.data[0].responded).toBe(true);
  });

  it('sin municipio pide completarlo', async () => {
    const t = asProvider();
    t.prisma.user.findUnique.mockResolvedValue({
      firstName: 'Luis',
      municipality: null,
      parish: null,
    });
    expect((await t.service.feed('prov1')).meta.needsLocation).toBe(true);
  });

  it('responde con el servicio que mejor coincide y avisa al comprador con su enlace', async () => {
    const t = asProvider();
    await t.service.respond('prov1', 'p1', 'Puedo ir mañana');
    expect(t.prisma.wantedResponse.create).toHaveBeenCalledWith({
      data: {
        postId: 'p1',
        providerId: 'prov1',
        serviceId: 'sv-b',
        message: 'Puedo ir mañana',
      },
    });
    expect(t.notifications.createForUser).toHaveBeenCalledWith(
      'buyer',
      expect.objectContaining({
        title: '✅ Luis ofrece lo que buscas',
        link: '/servicio/sv-b',
        message: 'Puedo ir mañana',
      })
    );
  });

  it('si ninguno coincide, usa su primer servicio', async () => {
    const t = asProvider();
    t.prisma.wantedPost.findUnique.mockResolvedValue({
      ...openPost,
      text: 'Alguien con camión de mudanza',
    });
    await t.service.respond('prov1', 'p1');
    expect(t.prisma.wantedResponse.create.mock.calls[0][0].data.serviceId).toBe(
      'sv-a'
    );
  });

  it('no responde dos veces, ni su propia búsqueda, ni una cerrada', async () => {
    let t = asProvider();
    t.prisma.wantedResponse.findUnique.mockResolvedValue({ id: 'r1' });
    await expect(t.service.respond('prov1', 'p1')).rejects.toBeInstanceOf(
      ConflictException
    );
    t = asProvider();
    await expect(t.service.respond('buyer', 'p1')).rejects.toBeInstanceOf(
      ForbiddenException
    );
    t = asProvider();
    t.prisma.wantedPost.findUnique.mockResolvedValue({
      ...openPost,
      status: 'CLOSED',
    });
    await expect(t.service.respond('prov1', 'p1')).rejects.toBeInstanceOf(
      NotFoundException
    );
    expect(t.prisma.wantedResponse.create).not.toHaveBeenCalled();
  });

  it('el mensaje del prestador también pasa por el filtro de contenido', async () => {
    const t = asProvider();
    await expect(
      t.service.respond('prov1', 'p1', 'llámame al 0414 123 4567')
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('WantedService — filtro de contenido', () => {
  const bad: Array<[string, string]> = [
    ['Busco a ese hijueputa que me estafó', 'palabras que no se permiten'],
    ['Necesito mierda de gallina para abono', 'palabras que no se permiten'],
    ['Puuuta madre dónde hay cemento', 'palabras que no se permiten'],
    ['Alguien que vote por el candidato', 'políticos o religiosos'],
    ['Busco pastor para la iglesia', 'políticos o religiosos'],
    ['Cemento, escríbeme a 0414 123 4567', 'teléfonos'],
    ['Cemento https://oferta.example', 'enlaces'],
    ['Cemento, correo juan@example.com', 'correos'],
  ];

  it.each(bad)('rechaza «%s» sin publicar ni avisar', async (text, hint) => {
    const { service, prisma, notifications } = build();
    const err: any = await service.create('buyer', { text }).catch((e) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect(String(err.message)).toContain(hint);
    expect(prisma.wantedPost.create).not.toHaveBeenCalled();
    expect(notifications.createForUser).not.toHaveBeenCalled();
  });

  it.each([
    'Cilindro de gas de 10 kg',
    'Alguien que arregle neveras',
    'Repuesto para moto 150cc',
    'Necesito 2 sacos de cemento y 3 pegas',
    'Cono de helado grande',
    'Perra cachorro raza pequeña',
    'Clases de matemáticas para sexto grado',
  ])('acepta una necesidad normal: «%s»', async (text) => {
    const { service } = build();
    await expect(service.create('buyer', { text })).resolves.toBeDefined();
  });

  it('el mensaje con el que un comercio responde también se filtra', async () => {
    const { service, prisma } = build();
    prisma.wantedPost.findUnique.mockResolvedValue({
      id: 'p1',
      userId: 'buyer',
      text: 'Cemento',
      status: 'OPEN',
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    await expect(
      service.respond('seller1', 'p1', 'Tengo, pero eres un idiota')
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.wantedResponse.create).not.toHaveBeenCalled();
  });
});

describe('WantedService', () => {
  it('también avisa a prestadores con un servicio parecido en el municipio', async () => {
    const { service, prisma, notifications } = build();
    prisma.commerce.findMany.mockResolvedValue([]);
    prisma.service.findMany.mockResolvedValue([
      { userId: 'plomero1', user: { commerce: null } },
      { userId: 'tienda2', user: { commerce: { id: 'c2' } } },
    ]);
    await service.create('buyer', { text: 'Alguien que arregle neveras' });
    const where = prisma.service.findMany.mock.calls[0][0].where;
    expect(where.status).toBe('ACTIVE');
    expect(where.userId).toEqual({ not: 'buyer' });
    expect(where.user).toEqual({
      isActive: true,
      municipality: { equals: 'Casacoima', mode: 'insensitive' },
    });
    expect(where.OR).toEqual(
      expect.arrayContaining([
        { name: { contains: 'neveras', mode: 'insensitive' } },
        { tags: { has: 'neveras' } },
      ])
    );
    const calls = notifications.createForUser.mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][0]).toBe('plomero1');
    expect(calls[0][1]).toMatchObject({
      title: '🔎 Alguien busca un servicio como el tuyo',
      link: '/se-busca',
      message: 'Alguien que arregle neveras',
    });
    expect(calls[1][1].link).toBe('/my-store');
  });

  it('quien coincide como comercio y como prestador recibe un solo aviso', async () => {
    const { service, prisma, notifications } = build();
    prisma.service.findMany.mockResolvedValue([
      { userId: 'seller1', user: { commerce: { id: 'c1' } } },
    ]);
    await service.create('buyer', { text: 'Cilindro de gas 10 kg' });
    expect(notifications.createForUser).toHaveBeenCalledTimes(1);
    expect(notifications.createForUser.mock.calls[0][1].title).toBe(
      '🔎 Alguien busca algo que vendes'
    );
  });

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
