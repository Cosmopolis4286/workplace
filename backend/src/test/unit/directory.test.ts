import 'reflect-metadata';
import { NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  DirectoryService,
  isOnDuty,
  sortPlaces,
} from '../../domains/platform/directory/directory.service';
import {
  CreateUsefulPlaceDto,
  UpdateUsefulPlaceDto,
} from '../../domains/platform/directory/dto/directory.dto';

const now = new Date('2026-12-27T15:00:00Z');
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
  createdAt: now,
  updatedAt: now,
  ...over,
});

describe('isOnDuty / sortPlaces', () => {
  it('de turno solo mientras la fecha no haya pasado', () => {
    expect(
      isOnDuty({ onDutyUntil: new Date('2026-12-28T00:00:00Z') }, now)
    ).toBe(true);
    expect(
      isOnDuty({ onDutyUntil: new Date('2026-12-27T14:00:00Z') }, now)
    ).toBe(false);
    expect(isOnDuty({ onDutyUntil: null }, now)).toBe(false);
  });

  it('de turno primero, luego categoría, orden manual y nombre', () => {
    const sorted = sortPlaces(
      [
        place({ id: 'a', name: 'Zeta', category: 'HEALTH' }),
        place({ id: 'b', name: 'Beta', category: 'PHARMACY', sortOrder: 2 }),
        place({ id: 'c', name: 'Alfa', category: 'PHARMACY', sortOrder: 2 }),
        place({
          id: 'd',
          name: 'Turno',
          category: 'PHARMACY',
          sortOrder: 9,
          onDutyUntil: new Date('2026-12-28T00:00:00Z'),
        }),
        place({ id: 'e', name: 'Primera', category: 'PHARMACY', sortOrder: 1 }),
      ] as any,
      now
    );
    expect(sorted.map((p) => p.id)).toEqual(['d', 'e', 'c', 'b', 'a']);
    expect(sorted[0].onDuty).toBe(true);
    expect(sorted[1].onDuty).toBe(false);
  });
});

describe('DirectoryService', () => {
  const prisma: any = {
    usefulPlace: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({}),
    },
    usefulPlaceReport: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const service = new DirectoryService(prisma);
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.usefulPlace.findMany.mockResolvedValue([
      place({ id: 'a', onDutyUntil: new Date('2026-12-28T00:00:00Z') }),
      place({ id: 'b', name: 'Otra' }),
    ]);
  });

  it('la lista pública solo trae lo activo y filtra por categoría y texto', async () => {
    await service.list({ category: 'PHARMACY' as any, q: ' curiapo ' }, now);
    const where = prisma.usefulPlace.findMany.mock.calls[0][0].where;
    expect(where.isActive).toBe(true);
    expect(where.category).toBe('PHARMACY');
    expect(where.OR).toHaveLength(3);
    expect(where.OR[0].name).toEqual({
      contains: 'curiapo',
      mode: 'insensitive',
    });
  });

  it('«de turno» deja solo lo que lo está ahora', async () => {
    const res = await service.list({ onDuty: '1' }, now);
    expect(res.data.map((p) => p.id)).toEqual(['a']);
  });

  it('el listado del equipo incluye lo desactivado', async () => {
    await service.listAll(now);
    expect(prisma.usefulPlace.findMany.mock.calls[0][0].where).toBeUndefined();
  });

  it('crear recorta, deja null lo vacío y convierte la fecha de turno', async () => {
    await service.create({
      name: '  Farmacia Sur ',
      category: 'PHARMACY' as any,
      phone: ' 0287-1234567 ',
      address: '   ',
      onDutyUntil: '2026-12-28T12:00:00Z',
    });
    const data = prisma.usefulPlace.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      name: 'Farmacia Sur',
      phone: '0287-1234567',
      address: null,
      isActive: true,
      sortOrder: 0,
    });
    expect(data.onDutyUntil).toEqual(new Date('2026-12-28T12:00:00Z'));
  });

  it('editar: null quita el turno, ausente no toca nada, vacío borra el campo', async () => {
    prisma.usefulPlace.findUnique.mockResolvedValue({ id: 'p1' });
    await service.update('p1', { onDutyUntil: null, hours: ' ' });
    let data = prisma.usefulPlace.update.mock.calls[0][0].data;
    expect(data.onDutyUntil).toBeNull();
    expect(data.hours).toBeNull();
    expect(data.phone).toBeUndefined();
    expect(data.name).toBeUndefined();
    await service.update('p1', { notes: 'x' });
    data = prisma.usefulPlace.update.mock.calls[1][0].data;
    expect(data.onDutyUntil).toBeUndefined();
  });

  it('editar o borrar algo que no existe es 404', async () => {
    prisma.usefulPlace.findUnique.mockResolvedValue(null);
    await expect(service.update('x', { name: 'Nuevo' })).rejects.toThrow(
      NotFoundException
    );
    await expect(service.remove('x')).rejects.toThrow(NotFoundException);
    expect(prisma.usefulPlace.delete).not.toHaveBeenCalled();
  });
});

describe('DTOs del directorio', () => {
  const errorsOf = async (cls: any, body: object) =>
    (
      await validate(plainToInstance(cls, body), {
        whitelist: true,
        forbidNonWhitelisted: true,
      })
    ).map((e) => e.property);

  it('acepta un lugar completo', async () => {
    expect(
      await errorsOf(CreateUsefulPlaceDto, {
        name: 'Farmacia Central',
        category: 'PHARMACY',
        phone: '0287-1234567',
        whatsapp: '+58 412 1234567',
        hours: 'Lun–Sáb 8:00–18:00',
        onDutyUntil: '2026-12-28T12:00:00Z',
      })
    ).toEqual([]);
  });

  it('rechaza categoría inválida, teléfonos con letras y nombre vacío', async () => {
    expect(
      await errorsOf(CreateUsefulPlaceDto, { name: 'x', category: 'NOPE' })
    ).toEqual(expect.arrayContaining(['name', 'category']));
    expect(await errorsOf(UpdateUsefulPlaceDto, { phone: 'llámame' })).toEqual([
      'phone',
    ]);
    expect(
      await errorsOf(UpdateUsefulPlaceDto, { onDutyUntil: 'mañana' })
    ).toEqual(['onDutyUntil']);
  });

  it('en edición se puede mandar null para quitar un dato', async () => {
    expect(
      await errorsOf(UpdateUsefulPlaceDto, { phone: null, onDutyUntil: null })
    ).toEqual([]);
  });
});
