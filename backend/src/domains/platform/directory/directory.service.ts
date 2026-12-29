import { createHash } from 'crypto';
import { Injectable, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Prisma, UsefulPlace } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  CreateUsefulPlaceDto,
  QueryDirectoryDto,
  ReportUsefulPlaceDto,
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

const DAY_MS = 24 * 60 * 60 * 1000;
// Plazo para volver a verificar un dato: lo que puede costar caro si está mal
// (farmacias, salud, emergencias) se revisa más seguido.
const STALE_DAYS: Record<string, number> = {
  PHARMACY: 90,
  HEALTH: 90,
  EMERGENCY: 90,
};
const STALE_DAYS_DEFAULT = 180;
// Con tantos avisos abiertos en un mismo lugar ya no se guardan más.
const MAX_OPEN_REPORTS_PER_PLACE = 30;
const MAX_OPEN_REPORTS_LISTED = 5;

/** «Por revisar»: nunca verificado o verificado hace más del plazo de su categoría. */
export function isStale(
  place: Pick<UsefulPlace, 'category' | 'lastVerifiedAt'>,
  now: Date
): boolean {
  if (!place.lastVerifiedAt) return true;
  const limit = STALE_DAYS[place.category] ?? STALE_DAYS_DEFAULT;
  return now.getTime() - place.lastVerifiedAt.getTime() > limit * DAY_MS;
}

// Campos que, si el equipo los edita, cuentan como haber revisado el dato.
const VERIFYING_FIELDS = [
  'name',
  'category',
  'phone',
  'whatsapp',
  'address',
  'area',
  'hours',
  'notes',
] as const;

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
    let data = sortPlaces(rows, now).map((p) => ({
      ...p,
      stale: isStale(p, now),
    }));
    if (query.onDuty === '1' || query.onDuty === 'true') {
      data = data.filter((p) => p.onDuty);
    }
    return { data };
  }

  /** Para el equipo: incluye lo desactivado, con «por revisar» y los avisos abiertos. */
  async listAll(now = new Date()) {
    const [rows, open] = await Promise.all([
      this.prisma.usefulPlace.findMany({ take: MAX_PLACES }),
      this.prisma.usefulPlaceReport.findMany({
        where: { resolvedAt: null },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          placeId: true,
          reason: true,
          comment: true,
          createdAt: true,
        },
        take: 1000,
      }),
    ]);
    const byPlace = new Map<string, typeof open>();
    for (const r of open) {
      byPlace.set(r.placeId, [...(byPlace.get(r.placeId) ?? []), r]);
    }
    const data = sortPlaces(rows, now)
      .map((p) => {
        const reports = byPlace.get(p.id) ?? [];
        return {
          ...p,
          stale: isStale(p, now),
          openReportsCount: reports.length,
          openReports: reports.slice(0, MAX_OPEN_REPORTS_LISTED),
        };
      })
      // Lo que tiene avisos abiertos primero (sort estable: conserva el resto del orden).
      .sort((a, b) => b.openReportsCount - a.openReportsCount);
    return { data };
  }

  /** El equipo confirma que el dato sigue vigente: sella la fecha y cierra los avisos abiertos. */
  async verify(id: string, now = new Date()) {
    const exists = await this.prisma.usefulPlace.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('Lugar no encontrado');
    const [place] = await this.prisma.$transaction([
      this.prisma.usefulPlace.update({
        where: { id },
        data: { lastVerifiedAt: now },
      }),
      this.prisma.usefulPlaceReport.updateMany({
        where: { placeId: id, resolvedAt: null },
        data: { resolvedAt: now },
      }),
    ]);
    return place;
  }

  /**
   * Aviso de un visitante (sin cuenta). No se guarda la IP, solo un hash para
   * no contar dos veces el mismo aviso de la misma persona; el resultado es
   * siempre «ok» para no revelar si ya había uno.
   */
  async report(id: string, dto: ReportUsefulPlaceDto, ip: string) {
    const place = await this.prisma.usefulPlace.findFirst({
      where: { id, isActive: true },
      select: { id: true },
    });
    if (!place) throw new NotFoundException('Lugar no encontrado');

    const reporterKey = createHash('sha256')
      .update(`directory-report:${ip}`)
      .digest('hex')
      .slice(0, 24);

    const [same, total] = await Promise.all([
      this.prisma.usefulPlaceReport.findFirst({
        where: {
          placeId: id,
          reporterKey,
          reason: dto.reason,
          resolvedAt: null,
        },
        select: { id: true },
      }),
      this.prisma.usefulPlaceReport.count({
        where: { placeId: id, resolvedAt: null },
      }),
    ]);
    if (!same && total < MAX_OPEN_REPORTS_PER_PLACE) {
      await this.prisma.usefulPlaceReport.create({
        data: {
          placeId: id,
          reason: dto.reason,
          comment: clean(dto.comment) ?? null,
          reporterKey,
        },
      });
    }
    return { ok: true };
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
      // Quien lo carga (a mano o desde una hoja) lo está dando por bueno ese día.
      lastVerifiedAt: new Date(),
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
        // Corregir un dato es haberlo revisado; cambiar solo el turno u el orden, no.
        ...(VERIFYING_FIELDS.some((f) => dto[f] !== undefined)
          ? { lastVerifiedAt: new Date() }
          : {}),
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
