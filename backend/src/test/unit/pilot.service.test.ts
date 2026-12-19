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
    storeDailyStat: { findMany: jest.fn().mockResolvedValue([]) },
    pilotWeeklySnapshot: {
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn().mockResolvedValue({}),
    },
    platformSetting: {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({}),
    },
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

describe('PilotService contactos, historial y metas', () => {
  it('sin datos: contactos en cero, sin historial ni metas', async () => {
    const { service } = build();
    const r = await service.metrics({});
    expect(r.contacts).toEqual({ views: 0, contacts: 0, contactPct: null });
    expect(r.history).toEqual([]);
    expect(r.targets).toEqual({});
  });

  it('calcula % de contacto sobre las visitas de las tiendas', async () => {
    const { service, prisma } = build();
    prisma.storeDailyStat.findMany.mockResolvedValue([
      { day: new Date(), storeViews: 40, contactClicks: 10 },
    ]);
    const r = await service.metrics({});
    expect(r.contacts).toEqual({ views: 40, contacts: 10, contactPct: 25 });
    expect(r.requests.weekly.at(-1)).toMatchObject({ views: 40, contacts: 10 });
  });

  it('devuelve las metas guardadas e ignora valores inválidos', async () => {
    const { service, prisma } = build();
    prisma.platformSetting.findUnique.mockResolvedValue({
      value: { requestsPerWeek: 20, updatedPct: 'x', contactPct: -1 },
    });
    expect((await service.metrics({})).targets).toEqual({
      requestsPerWeek: 20,
    });
  });

  it('setTargets mezcla y borra metas con null', async () => {
    const { service, prisma } = build();
    prisma.platformSetting.findUnique.mockResolvedValue({
      value: { requestsPerWeek: 20, updatedPct: 60 },
    });
    const r = await service.setTargets('admin1', {
      updatedPct: null,
      contactPct: 30,
    });
    expect(r).toEqual({ requestsPerWeek: 20, contactPct: 30 });
    expect(prisma.platformSetting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: 'pilot.targets' },
        update: expect.objectContaining({ updatedById: 'admin1' }),
      })
    );
  });

  it('saveSnapshots guarda una foto por localidad más la general', async () => {
    const { service, prisma } = build();
    prisma.user.groupBy.mockResolvedValue([{ city: 'El Triunfo' }]);
    const saved = await service.saveSnapshots(new Date('2026-12-20T22:00:00Z'));
    expect(saved).toBeGreaterThanOrEqual(2);
    const keys = prisma.pilotWeeklySnapshot.upsert.mock.calls.map(
      (c: any) => c[0].where.weekStart_locality.locality
    );
    expect(keys).toContain('');
    expect(keys).toContain('el triunfo');
  });
});
