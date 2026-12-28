import { groupDemandTerms } from '../../domains/commerce-core/services/opportunity-demand.util';
import { ServicesService } from '../../domains/commerce-core/services/services.service';
import { WantedService } from '../../domains/commerce-core/catalog/wanted.service';

describe('groupDemandTerms', () => {
  it('junta lo igual salvo mayúsculas, tildes y espacios, y cuenta', () => {
    const res = groupDemandTerms([
      'Repuesto de lavadora',
      'repuesto  de  LAVADORA',
      'Cilindro de gas',
      'repuesto de lavadora ',
    ]);
    expect(res).toEqual([
      { query: 'repuesto de lavadora', count: 3 },
      { query: 'cilindro de gas', count: 1 },
    ]);
    expect(
      groupDemandTerms(['Reparación de neveras', 'reparacion de neveras'])[0]
        .count
    ).toBe(2);
  });

  it('ignora vacíos, ordena por cantidad y respeta el límite', () => {
    const res = groupDemandTerms(['  ', 'b', 'a', 'a', 'c'], 2);
    expect(res).toEqual([
      { query: 'a', count: 2 },
      { query: 'b', count: 1 },
    ]);
  });
});

describe('ServicesService.getOpportunities — demanda de «Se busca»', () => {
  function build() {
    const prisma: any = {
      serviceRequest: { findMany: jest.fn().mockResolvedValue([]) },
      unmetSearch: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ query: 'Queso' }, { query: 'queso' }]),
      },
      wantedPost: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { text: 'Cilindro de gas' },
            { text: 'cilindro de gas' },
            { text: 'Pintura blanca' },
          ]),
      },
    };
    const svc: any = Object.create(ServicesService.prototype);
    svc.prisma = prisma;
    return { svc: svc as ServicesService, prisma };
  }

  it('devuelve las búsquedas publicadas agrupadas, sin datos de quien las hizo', async () => {
    const { svc, prisma } = build();
    const res: any = await svc.getOpportunities();
    expect(res.wantedDemand).toEqual([
      { query: 'cilindro de gas', count: 2 },
      { query: 'pintura blanca', count: 1 },
    ]);
    expect(res.unmetQueries).toEqual([{ query: 'queso', count: 2 }]);
    // Solo se pide el texto: nunca userId.
    expect(prisma.wantedPost.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ select: { text: true } })
    );
  });

  it('con ciudad filtra por municipio o parroquia', async () => {
    const { svc, prisma } = build();
    await svc.getOpportunities('El Triunfo');
    const where = prisma.wantedPost.findMany.mock.calls[0][0].where;
    expect(where.OR).toEqual([
      { municipality: { equals: 'El Triunfo', mode: 'insensitive' } },
      { parish: { equals: 'El Triunfo', mode: 'insensitive' } },
    ]);
  });
});

describe('WantedService.recordUnmetSearch', () => {
  function build() {
    const prisma: any = {
      unmetSearch: {
        create: jest.fn().mockResolvedValue({}),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({ city: 'El Triunfo' }),
      },
    };
    const svc = new WantedService(prisma, {} as any, {} as any);
    return { svc, prisma };
  }

  it('guarda el texto limpio y la ciudad de la cuenta, sin el usuario', async () => {
    const { svc, prisma } = build();
    await svc.recordUnmetSearch('  Repuesto   de LAVADORA ', 'u1');
    expect(prisma.unmetSearch.create).toHaveBeenCalledWith({
      data: { query: 'repuesto de lavadora', city: 'El Triunfo' },
    });
  });

  it('sin sesión guarda la ciudad vacía y no consulta usuarios', async () => {
    const { svc, prisma } = build();
    await svc.recordUnmetSearch('cilindro de gas');
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.unmetSearch.create).toHaveBeenCalledWith({
      data: { query: 'cilindro de gas', city: null },
    });
  });

  it('no cuenta dos veces el mismo texto registrado hace un momento', async () => {
    const { svc, prisma } = build();
    prisma.unmetSearch.findFirst.mockResolvedValue({ id: 'ya' });
    await svc.recordUnmetSearch('cilindro de gas', 'u1');
    expect(prisma.unmetSearch.create).not.toHaveBeenCalled();
    expect(prisma.unmetSearch.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ query: 'cilindro de gas' }),
      })
    );
  });

  it('descarta textos muy cortos o largos y los que no se pueden mostrar', async () => {
    const { svc, prisma } = build();
    await svc.recordUnmetSearch('ab');
    await svc.recordUnmetSearch('a'.repeat(81));
    await svc.recordUnmetSearch('escríbeme al 0414 1234567 por favor');
    await svc.recordUnmetSearch('visita www.ejemplo.com ya');
    expect(prisma.unmetSearch.create).not.toHaveBeenCalled();
  });
});
