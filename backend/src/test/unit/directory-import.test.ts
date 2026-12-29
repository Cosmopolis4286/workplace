import 'reflect-metadata';
import {
  DirectoryService,
  placeKey,
} from '../../domains/platform/directory/directory.service';

describe('placeKey', () => {
  it('ignora mayúsculas, tildes, signos y formato del teléfono', () => {
    expect(placeKey('Farmacia  «San José»', '0287-123 4567')).toBe(
      placeKey('farmacia san jose', '02871234567')
    );
    expect(placeKey('Farmacia Central', null)).not.toBe(
      placeKey('Farmacia Central', '0287-1')
    );
  });
});

describe('DirectoryService.importPlaces', () => {
  let prisma: any;
  let service: DirectoryService;

  beforeEach(() => {
    prisma = {
      usefulPlace: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ name: 'Hospital Central', phone: '0287-111' }]),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    service = new DirectoryService(prisma);
  });

  it('crea las filas buenas, salta repetidos y dice qué fila falló y por qué', async () => {
    const res = await service.importPlaces([
      { name: 'Farmacia Sur', category: 'PHARMACY', phone: '0287-222 3333' },
      { name: 'hospital  central', category: 'HEALTH', phone: '0287111' },
      { name: 'Bomberos', category: 'NO_EXISTE' },
      { name: 'Policía', category: 'EMERGENCY', phone: 'abc' },
      'no soy una fila',
      { name: 'Farmacia Sur', category: 'PHARMACY', phone: '02872223333' },
    ]);
    expect(res.created).toBe(1);
    expect(res.skipped).toBe(2);
    expect(res.errors.map((e) => e.row)).toEqual([3, 4, 5]);
    expect(res.errors[0].message).toContain('category');
    expect(res.errors[1].message).toContain('phone');
    const data = prisma.usefulPlace.createMany.mock.calls[0][0].data;
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({
      name: 'Farmacia Sur',
      category: 'PHARMACY',
      isActive: true,
      sortOrder: 0,
    });
    expect(data[0].lastVerifiedAt).toBeInstanceOf(Date);
  });

  it('sin filas nuevas no toca la base', async () => {
    const res = await service.importPlaces([
      { name: 'Hospital Central', category: 'HEALTH', phone: '0287-111' },
    ]);
    expect(res).toEqual({ created: 0, skipped: 1, errors: [] });
    expect(prisma.usefulPlace.createMany).not.toHaveBeenCalled();
  });

  it('respeta el tope de 300 lugares', async () => {
    prisma.usefulPlace.findMany.mockResolvedValue(
      Array.from({ length: 299 }, (_, i) => ({
        name: `Lugar ${i}`,
        phone: null,
      }))
    );
    const res = await service.importPlaces([
      { name: 'Nuevo uno', category: 'OTHER' },
      { name: 'Nuevo dos', category: 'OTHER' },
    ]);
    expect(res.created).toBe(1);
    expect(res.errors).toEqual([
      { row: 2, message: 'El directorio admite 300 lugares' },
    ]);
  });
});
