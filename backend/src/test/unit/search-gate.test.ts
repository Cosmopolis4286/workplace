import { PilotService } from '../../domains/commerce-core/pilot/pilot.service';

function build(rows: any[] = []) {
  const prisma: any = {
    searchGateDaily: {
      upsert: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue(rows),
    },
  };
  return { service: new PilotService(prisma), prisma };
}

describe('tope de búsqueda sin sesión', () => {
  it('suma 1 al contador del día sin guardar datos del visitante', async () => {
    const { service, prisma } = build();
    await service.recordSearchGate('SHOWN');
    const args = prisma.searchGateDaily.upsert.mock.calls[0][0];
    expect(args.create).toMatchObject({ kind: 'SHOWN', count: 1 });
    expect(args.update).toEqual({ count: { increment: 1 } });
    expect(Object.keys(args.create).sort()).toEqual(['count', 'day', 'kind']);
  });

  it('calcula el porcentaje que toca «Inicia sesión»', async () => {
    const { service } = build([
      { kind: 'SHOWN', count: 60 },
      { kind: 'SHOWN', count: 40 },
      { kind: 'CLICKED', count: 12 },
      { kind: 'CLICKED', count: 3 },
    ]);
    expect(await service.searchGate(30)).toEqual({
      days: 30,
      shown: 100,
      clicked: 15,
      clickedPct: 15,
    });
  });

  it('sin datos el porcentaje es nulo', async () => {
    const { service } = build();
    expect((await service.searchGate()).clickedPct).toBeNull();
  });
});
