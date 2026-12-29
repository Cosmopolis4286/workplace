import 'reflect-metadata';
import { NotFoundException } from '@nestjs/common';
import {
  DirectoryService,
  isStale,
} from '../../domains/platform/directory/directory.service';

const now = new Date('2026-12-29T15:00:00Z');
const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000);
const place = (over: any = {}) => ({
  id: 'p1',
  name: 'Farmacia Central',
  category: 'PHARMACY',
  phone: null,
  whatsapp: null,
  address: null,
  area: null,
  hours: null,
  notes: null,
  onDutyUntil: null,
  isActive: true,
  sortOrder: 0,
  lastVerifiedAt: daysAgo(10),
  createdAt: now,
  updatedAt: now,
  ...over,
});

describe('isStale (por revisar)', () => {
  it('nunca verificado es por revisar', () => {
    expect(
      isStale({ category: 'OTHER', lastVerifiedAt: null } as any, now)
    ).toBe(true);
  });

  it('farmacias, salud y emergencias vencen a los 90 días; el resto a los 180', () => {
    for (const category of ['PHARMACY', 'HEALTH', 'EMERGENCY']) {
      expect(
        isStale({ category, lastVerifiedAt: daysAgo(89) } as any, now)
      ).toBe(false);
      expect(
        isStale({ category, lastVerifiedAt: daysAgo(91) } as any, now)
      ).toBe(true);
    }
    expect(
      isStale({ category: 'BANK', lastVerifiedAt: daysAgo(150) } as any, now)
    ).toBe(false);
    expect(
      isStale({ category: 'BANK', lastVerifiedAt: daysAgo(181) } as any, now)
    ).toBe(true);
  });
});

describe('DirectoryService — verificación y avisos', () => {
  let prisma: any;
  let service: DirectoryService;

  beforeEach(() => {
    prisma = {
      usefulPlace: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue({ id: 'p1' }),
        findFirst: jest.fn().mockResolvedValue({ id: 'p1' }),
        create: jest.fn().mockResolvedValue({}),
        update: jest.fn().mockResolvedValue({ id: 'p1' }),
      },
      usefulPlaceReport: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
    };
    service = new DirectoryService(prisma);
  });

  it('la lista pública marca «por revisar»', async () => {
    prisma.usefulPlace.findMany.mockResolvedValue([
      place({ id: 'a', lastVerifiedAt: daysAgo(5) }),
      place({ id: 'b', name: 'Vieja', lastVerifiedAt: daysAgo(200) }),
    ]);
    const res = await service.list({}, now);
    expect(
      Object.fromEntries(res.data.map((p: any) => [p.id, p.stale]))
    ).toEqual({
      a: false,
      b: true,
    });
  });

  it('el equipo ve «por revisar» y los avisos abiertos, con los avisados primero', async () => {
    prisma.usefulPlace.findMany.mockResolvedValue([
      place({ id: 'a', name: 'Alfa' }),
      place({ id: 'b', name: 'Beta' }),
    ]);
    prisma.usefulPlaceReport.findMany.mockResolvedValue([
      {
        id: 'r1',
        placeId: 'b',
        reason: 'CLOSED',
        comment: null,
        createdAt: now,
      },
      {
        id: 'r2',
        placeId: 'b',
        reason: 'WRONG_PHONE',
        comment: 'ahora 0287',
        createdAt: now,
      },
    ]);
    const res = await service.listAll(now);
    expect(res.data.map((p: any) => p.id)).toEqual(['b', 'a']);
    expect(res.data[0]).toMatchObject({ openReportsCount: 2, stale: false });
    expect(res.data[1].openReportsCount).toBe(0);
  });

  it('verificar sella la fecha y cierra los avisos abiertos', async () => {
    await service.verify('p1', now);
    expect(prisma.usefulPlace.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { lastVerifiedAt: now },
    });
    expect(prisma.usefulPlaceReport.updateMany).toHaveBeenCalledWith({
      where: { placeId: 'p1', resolvedAt: null },
      data: { resolvedAt: now },
    });
    prisma.usefulPlace.findUnique.mockResolvedValue(null);
    await expect(service.verify('x')).rejects.toThrow(NotFoundException);
  });

  it('crear y corregir un dato cuentan como revisarlo; cambiar solo el turno u orden, no', async () => {
    await service.create({ name: 'Farmacia Sur', category: 'PHARMACY' as any });
    expect(
      prisma.usefulPlace.create.mock.calls[0][0].data.lastVerifiedAt
    ).toBeInstanceOf(Date);

    await service.update('p1', { phone: '0287-1234567' });
    expect(
      prisma.usefulPlace.update.mock.calls[0][0].data.lastVerifiedAt
    ).toBeInstanceOf(Date);

    await service.update('p1', {
      onDutyUntil: null,
      sortOrder: 3,
      isActive: false,
    });
    expect(prisma.usefulPlace.update.mock.calls[1][0].data).not.toHaveProperty(
      'lastVerifiedAt'
    );
  });

  describe('report', () => {
    it('guarda el aviso con un hash en vez de la IP', async () => {
      const res = await service.report(
        'p1',
        { reason: 'CLOSED' as any, comment: ' cerró ' },
        '10.0.0.5'
      );
      expect(res).toEqual({ ok: true });
      const data = prisma.usefulPlaceReport.create.mock.calls[0][0].data;
      expect(data).toMatchObject({
        placeId: 'p1',
        reason: 'CLOSED',
        comment: 'cerró',
      });
      expect(data.reporterKey).toMatch(/^[0-9a-f]{24}$/);
      expect(JSON.stringify(data)).not.toContain('10.0.0.5');
    });

    it('el mismo aviso de la misma persona no se repite, y responde igual', async () => {
      prisma.usefulPlaceReport.findFirst.mockResolvedValue({ id: 'r1' });
      expect(
        await service.report('p1', { reason: 'CLOSED' as any }, '10.0.0.5')
      ).toEqual({ ok: true });
      expect(prisma.usefulPlaceReport.create).not.toHaveBeenCalled();
    });

    it('con 30 avisos abiertos ya no guarda más', async () => {
      prisma.usefulPlaceReport.count.mockResolvedValue(30);
      await service.report('p1', { reason: 'OTHER' as any }, '10.0.0.9');
      expect(prisma.usefulPlaceReport.create).not.toHaveBeenCalled();
    });

    it('un lugar inexistente o oculto es 404', async () => {
      prisma.usefulPlace.findFirst.mockResolvedValue(null);
      await expect(
        service.report('x', { reason: 'CLOSED' as any }, '10.0.0.5')
      ).rejects.toThrow(NotFoundException);
    });
  });
});
