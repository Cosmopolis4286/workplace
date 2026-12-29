import { Injectable, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Prisma, UsefulPlace } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  CreateUsefulPlaceDto,
  QueryDirectoryDto,
  UpdateUsefulPlaceDto,
} from './dto/directory.dto';

const MAX_PLACES = 300;
// Orden en que se muestran las categorías: lo que más se busca primero.
const CATEGORY_ORDER: string[] = [
  'PHARMACY',
  'HEALTH',
  'EMERGENCY',
  'GOVERNMENT',
  'UTILITY',
  'TRANSPORT',
  'BANK',
  'OTHER',
];

/** Texto limpio: recorta y deja null lo vacío (así «borrar» un campo lo quita). */
function clean(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const t = value.trim();
  return t === '' ? null : t;
}

export function isOnDuty(
  place: Pick<UsefulPlace, 'onDutyUntil'>,
  now: Date
): boolean {
  return !!place.onDutyUntil && place.onDutyUntil.getTime() > now.getTime();
}

/** De turno primero, luego por categoría, orden manual y nombre. */
export function sortPlaces<T extends UsefulPlace>(
  places: T[],
  now: Date
): (T & { onDuty: boolean })[] {
  return places
    .map((p) => ({ ...p, onDuty: isOnDuty(p, now) }))
    .sort(
      (a, b) =>
        Number(b.onDuty) - Number(a.onDuty) ||
        CATEGORY_ORDER.indexOf(a.category) -
          CATEGORY_ORDER.indexOf(b.category) ||
        a.sortOrder - b.sortOrder ||
        a.name.localeCompare(b.name, 'es')
    );
}

/** Clave para detectar repetidos: nombre sin tildes/mayúsculas + solo dígitos del teléfono. */
export function placeKey(name: string, phone?: string | null): string {
  const n = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim();
  return `${n}|${(phone ?? '').replace(/\D/g, '')}`;
}

export interface ImportResult {
  created: number;
  skipped: number;
  errors: { row: number; message: string }[];
}

@Injectable()
export class DirectoryService {
  constructor(private readonly prisma: PrismaService) {}

  /** Lista pública: solo lo activo, con «onDuty» calculado a la fecha de hoy. */
  async list(query: QueryDirectoryDto, now = new Date()) {
    const q = query.q?.trim();
    const where: Prisma.UsefulPlaceWhereInput = {
      isActive: true,
      ...(query.category ? { category: query.category } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { area: { contains: q, mode: 'insensitive' } },
              { address: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const rows = await this.prisma.usefulPlace.findMany({
      where,
      take: MAX_PLACES,
    });
    let data = sortPlaces(rows, now);
    if (query.onDuty === '1' || query.onDuty === 'true') {
      data = data.filter((p) => p.onDuty);
    }
    return { data };
  }

  /** Para el equipo: incluye lo desactivado. */
  async listAll(now = new Date()) {
    const rows = await this.prisma.usefulPlace.findMany({ take: MAX_PLACES });
    return { data: sortPlaces(rows, now) };
  }

  private toCreateData(dto: CreateUsefulPlaceDto) {
    return {
      name: dto.name.trim(),
      category: dto.category,
      phone: clean(dto.phone),
      whatsapp: clean(dto.whatsapp),
      address: clean(dto.address),
      area: clean(dto.area),
      hours: clean(dto.hours),
      notes: clean(dto.notes),
      onDutyUntil: dto.onDutyUntil ? new Date(dto.onDutyUntil) : null,
      isActive: dto.isActive ?? true,
      sortOrder: dto.sortOrder ?? 0,
    };
  }

  create(dto: CreateUsefulPlaceDto) {
    return this.prisma.usefulPlace.create({ data: this.toCreateData(dto) });
  }

  /**
   * Carga masiva (desde una hoja de cálculo). Cada fila se valida como un lugar
   * nuevo; las malas se reportan con su número y las que ya existen (mismo
   * nombre y teléfono) se saltan, así repetir la carga no duplica nada.
   */
  async importPlaces(rows: unknown[]): Promise<ImportResult> {
    const existing = await this.prisma.usefulPlace.findMany({
      select: { name: true, phone: true },
      take: MAX_PLACES,
    });
    const seen = new Set(existing.map((p) => placeKey(p.name, p.phone)));
    let room = MAX_PLACES - existing.length;

    const toCreate: ReturnType<DirectoryService['toCreateData']>[] = [];
    const result: ImportResult = { created: 0, skipped: 0, errors: [] };

    for (let i = 0; i < rows.length; i++) {
      const row = i + 1;
      const raw = rows[i];
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        result.errors.push({ row, message: 'La fila no es válida' });
        continue;
      }
      const dto = plainToInstance(CreateUsefulPlaceDto, raw);
      const problems = await validate(dto, {
        whitelist: true,
        forbidNonWhitelisted: false,
      });
      if (problems.length) {
        const first = Object.values(problems[0].constraints ?? {})[0];
        result.errors.push({
          row,
          message: `${problems[0].property}: ${first ?? 'valor no válido'}`,
        });
        continue;
      }
      const key = placeKey(dto.name, dto.phone);
      if (seen.has(key)) {
        result.skipped++;
        continue;
      }
      if (room <= 0) {
        result.errors.push({
          row,
          message: `El directorio admite ${MAX_PLACES} lugares`,
        });
        continue;
      }
      seen.add(key);
      room--;
      toCreate.push(this.toCreateData(dto));
    }

    if (toCreate.length) {
      await this.prisma.usefulPlace.createMany({ data: toCreate });
    }
    result.created = toCreate.length;
    return result;
  }

  async update(id: string, dto: UpdateUsefulPlaceDto) {
    const exists = await this.prisma.usefulPlace.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('Lugar no encontrado');
    return this.prisma.usefulPlace.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        category: dto.category,
        phone: clean(dto.phone),
        whatsapp: clean(dto.whatsapp),
        address: clean(dto.address),
        area: clean(dto.area),
        hours: clean(dto.hours),
        notes: clean(dto.notes),
        onDutyUntil:
          dto.onDutyUntil === undefined
            ? undefined
            : dto.onDutyUntil
              ? new Date(dto.onDutyUntil)
              : null,
        isActive: dto.isActive,
        sortOrder: dto.sortOrder,
      },
    });
  }

  async remove(id: string) {
    const exists = await this.prisma.usefulPlace.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('Lugar no encontrado');
    await this.prisma.usefulPlace.delete({ where: { id } });
  }
}
