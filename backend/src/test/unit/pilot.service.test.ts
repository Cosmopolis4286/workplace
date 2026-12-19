import { PilotService } from '../../domains/commerce-core/pilot/pilot.service';

function build() {
  const prisma: any = {
    serviceRequest: { findMany: jest.fn().mockResolvedValue([]) },
    commerce: {
      findMany: jest.fn().mockResolvedValue([]),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    product: { groupBy: jest.fn().mockResolvedValue([]) },
    user: { groupBy: jest.fn().mockResolvedValue([]) },
  };
  return { service: new PilotService(prisma), prisma };
}

describe('PilotService.metrics', () => {
  it('sin datos devuelve ceros y porcentajes nulos', async () => {
    const { service } = build();
    const r = await service.metrics({});
    expect(r.requests.requests).toBe(0);
    expect(r.requests.respondedPct).toBeNull();
    expect(r.requests.weekly).toHaveLength(4);
    expect(r.commerces).toMatchObject({ published: 0, updatedPct: null });
  });

  it('filtra por localidad sin distinguir mayúsculas en solicitudes y comercios', async () => {
    const { service, prisma } = build();
    await service.metrics({ locality: ' El Triunfo ', weeks: 2 });
    const where = prisma.serviceRequest.findMany.mock.calls[0][0].where;
    expect(where.service.user.OR[0].city).toEqual({
      equals: 'El Triunfo',
      mode: 'insensitive',
    });
    const cw = prisma.commerce.findMany.mock.calls[0][0].where;
    expect(cw.OR).toHaveLength(3);
  });

  it('cuenta comercios con catálogo actualizado esta semana', async () => {
    const { service, prisma } = build();
    prisma.commerce.findMany.mockResolvedValue([
      { id: 'c1' },
      { id: 'c2' },
      { id: 'c3' },
    ]);
    prisma.product.groupBy.mockResolvedValue([
      { commerceId: 'c1', _max: { updatedAt: new Date() } },
      { commerceId: 'c2', _max: { updatedAt: new Date('2020-01-01') } },
    ]);
    const r = await service.metrics({});
    expect(r.commerces).toEqual({
      published: 3,
      withCatalog: 2,
      updatedThisWeek: 1,
      updatedPct: 50,
      notUpdated: 1,
    });
  });

  it('une y ordena las localidades de servicios y comercios sin duplicar', async () => {
    const { service, prisma } = build();
    prisma.user.groupBy.mockResolvedValue([
      { city: 'El Triunfo', _count: { _all: 2 } },
    ]);
    prisma.commerce.groupBy.mockResolvedValue([
      { city: 'el triunfo', _count: { _all: 1 } },
      { city: 'Curiapo', _count: { _all: 1 } },
    ]);
    const r = await service.metrics({});
    expect(r.localities).toEqual(['Curiapo', 'El Triunfo']);
  });
});
