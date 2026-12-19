import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { publicProductWhere } from '../catalog/catalog.service';
import {
  bucketVisits,
  buildWeeklyBuckets,
  localityKey,
  sanitizeTargets,
  totalsOf,
  visitTotals,
  weekStart,
  PilotRequestInput,
  PilotTargets,
  TARGET_KEYS,
} from './pilot-metrics.util';
import { PilotQueryDto, UpdatePilotTargetsDto } from './dto/pilot.dto';

export const PILOT_TARGETS_KEY = 'pilot.targets';
const MAX_VISIT_ROWS = 50_000;

const MAX_REQUESTS = 20_000;
const DAY_MS = 86_400_000;
// Indicador del plan: actualizó su disponibilidad al menos una vez por semana.
const WEEKLY_UPDATE_DAYS = 7;

@Injectable()
export class PilotService {
  constructor(private readonly prisma: PrismaService) {}

  /** Suma 1 al contador del día (UTC). Sin datos del visitante. */
  async recordSearchGate(kind: 'SHOWN' | 'CLICKED') {
    const day = new Date(new Date().toISOString().slice(0, 10));
    await this.prisma.searchGateDaily.upsert({
      where: { day_kind: { day, kind } },
      create: { day, kind, count: 1 },
      update: { count: { increment: 1 } },
    });
  }

  /** Visitas que llegaron al tope vs. las que tocaron «Inicia sesión». */
  async searchGate(days = 30) {
    const since = new Date(Date.now() - days * 86_400_000);
    const rows = await this.prisma.searchGateDaily.findMany({
      where: { day: { gte: since } },
      orderBy: { day: 'asc' },
    });
    const shown = rows
      .filter((r) => r.kind === 'SHOWN')
      .reduce((a, r) => a + r.count, 0);
    const clicked = rows
      .filter((r) => r.kind === 'CLICKED')
      .reduce((a, r) => a + r.count, 0);
    return {
      days,
      shown,
      clicked,
      clickedPct: shown > 0 ? Math.round((clicked / shown) * 1000) / 10 : null,
    };
  }

  async metrics(dto: PilotQueryDto) {
    const weeks = dto.weeks ?? 4;
    const locality = dto.locality?.trim() || null;
    const now = new Date();
    const since = new Date(weekStart(now).getTime() - (weeks - 1) * 7 * DAY_MS);

    const [requests, commerces, localities, visits, history, targets] =
      await Promise.all([
        this.requests(locality, since),
        this.commerces(locality, now),
        this.localities(),
        this.visits(locality, since),
        this.history(locality, since),
        this.targets(),
      ]);

    const buckets = buildWeeklyBuckets(requests, weeks, now);
    const visitBuckets = bucketVisits(visits, weeks, now);
    return {
      locality,
      weeks,
      generatedAt: now,
      requests: {
        ...totalsOf(buckets),
        weekly: buckets.map((b) => ({
          ...b,
          ...(visitBuckets.get(b.weekStart) ?? {
            views: 0,
            contacts: 0,
            contactPct: null,
          }),
        })),
      },
      contacts: visitTotals(visitBuckets.values()),
      commerces,
      history,
      targets,
      localities,
    };
  }

  /** Metas de éxito que define el equipo local (vacío = sin metas). */
  async targets(): Promise<PilotTargets> {
    const row = await this.prisma.platformSetting.findUnique({
      where: { key: PILOT_TARGETS_KEY },
    });
    return sanitizeTargets(row?.value);
  }

  async setTargets(userId: string, dto: UpdatePilotTargetsDto) {
    const current = await this.targets();
    const next: PilotTargets = { ...current };
    for (const key of TARGET_KEYS) {
      if (!(key in dto)) continue;
      const v = dto[key];
      if (v === null || v === undefined) delete next[key];
      else next[key] = v;
    }
    await this.prisma.platformSetting.upsert({
      where: { key: PILOT_TARGETS_KEY },
      update: { value: next as Prisma.InputJsonValue, updatedById: userId },
      create: {
        key: PILOT_TARGETS_KEY,
        value: next as Prisma.InputJsonValue,
        updatedById: userId,
      },
    });
    return next;
  }

  private localityCommerceWhere(
    locality: string | null
  ): Prisma.CommerceWhereInput {
    if (!locality) return {};
    const loc = { equals: locality, mode: 'insensitive' as const };
    return { OR: [{ city: loc }, { municipality: loc }, { parish: loc }] };
  }

  /** Visitas y contactos diarios de las tiendas publicadas de la localidad. */
  private visits(locality: string | null, since: Date) {
    return this.prisma.storeDailyStat.findMany({
      where: {
        day: { gte: since },
        commerce: {
          slug: { not: null },
          isPublic: true,
          ...this.localityCommerceWhere(locality),
        },
      },
      select: { day: true, storeViews: true, contactClicks: true },
      take: MAX_VISIT_ROWS,
    });
  }

  /** Fotos semanales guardadas (más antigua primero) de la localidad. */
  private async history(locality: string | null, since: Date) {
    const rows = await this.prisma.pilotWeeklySnapshot.findMany({
      where: { locality: localityKey(locality), weekStart: { gte: since } },
      orderBy: { weekStart: 'asc' },
      take: 60,
    });
    return rows.map((r) => ({
      weekStart: r.weekStart.toISOString().slice(0, 10),
      published: r.published,
      withCatalog: r.withCatalog,
      updatedThisWeek: r.updatedThisWeek,
      updatedPct: r.withCatalog
        ? Math.round((r.updatedThisWeek / r.withCatalog) * 100)
        : null,
    }));
  }

  /** Foto de la semana actual para todas las localidades; la usa el scheduler. */
  async saveSnapshots(now = new Date()): Promise<number> {
    const week = weekStart(now);
    const names = await this.localities();
    const targets: (string | null)[] = [null, ...names];
    let saved = 0;
    for (const name of targets) {
      const c = await this.commerces(name, now);
      const key = localityKey(name);
      await this.prisma.pilotWeeklySnapshot.upsert({
        where: { weekStart_locality: { weekStart: week, locality: key } },
        update: {
          published: c.published,
          withCatalog: c.withCatalog,
          updatedThisWeek: c.updatedThisWeek,
        },
        create: {
          weekStart: week,
          locality: key,
          published: c.published,
          withCatalog: c.withCatalog,
          updatedThisWeek: c.updatedThisWeek,
        },
      });
      saved++;
    }
    return saved;
  }

  private async requests(locality: string | null, since: Date) {
    const where: Prisma.ServiceRequestWhereInput = {
      createdAt: { gte: since },
      ...(locality
        ? {
            service: {
              user: {
                OR: [
                  { city: { equals: locality, mode: 'insensitive' } },
                  { municipality: { equals: locality, mode: 'insensitive' } },
                  { parish: { equals: locality, mode: 'insensitive' } },
                ],
              },
            },
          }
        : {}),
    };
    const rows = await this.prisma.serviceRequest.findMany({
      where,
      select: {
        createdAt: true,
        providerId: true,
        statusHistory: {
          select: { changedBy: true, newStatus: true, createdAt: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: MAX_REQUESTS,
    });
    return rows.map((r): PilotRequestInput => ({
      createdAt: r.createdAt,
      providerId: r.providerId,
      history: r.statusHistory,
    }));
  }

  /**
   * Comercios publicados de la localidad y cuántos mantienen el catálogo al día
   * (algún producto actualizado en los últimos 7 días). Es una foto de hoy: no
   * guardamos historial de actualizaciones.
   */
  private async commerces(locality: string | null, now: Date) {
    const loc = locality
      ? { equals: locality, mode: 'insensitive' as const }
      : null;
    const where: Prisma.CommerceWhereInput = {
      slug: { not: null },
      isPublic: true,
      user: { isActive: true },
      ...(loc
        ? { OR: [{ city: loc }, { municipality: loc }, { parish: loc }] }
        : {}),
    };
    const rows = await this.prisma.commerce.findMany({
      where,
      select: { id: true },
      take: 5000,
    });
    const ids = rows.map((c) => c.id);
    const fresh = ids.length
      ? await this.prisma.product.groupBy({
          by: ['commerceId'],
          where: { ...publicProductWhere(), commerceId: { in: ids } },
          _max: { updatedAt: true },
        })
      : [];
    const cutoff = now.getTime() - WEEKLY_UPDATE_DAYS * DAY_MS;
    const updated = fresh.filter(
      (f) => f._max.updatedAt && f._max.updatedAt.getTime() >= cutoff
    ).length;
    const withCatalog = fresh.length;
    return {
      published: ids.length,
      withCatalog,
      updatedThisWeek: updated,
      updatedPct: withCatalog
        ? Math.round((updated / withCatalog) * 100)
        : null,
      notUpdated: withCatalog - updated,
    };
  }

  private async localities() {
    const [fromServices, fromCommerces] = await Promise.all([
      this.prisma.user.groupBy({
        by: ['city'],
        where: { city: { not: null }, services: { some: {} } },
        _count: { _all: true },
        orderBy: { _count: { city: 'desc' } },
        take: 30,
      }),
      this.prisma.commerce.groupBy({
        by: ['city'],
        where: { city: { not: null }, slug: { not: null }, isPublic: true },
        _count: { _all: true },
        orderBy: { _count: { city: 'desc' } },
        take: 30,
      }),
    ]);
    const names = new Map<string, string>();
    for (const g of [...fromServices, ...fromCommerces]) {
      const n = (g.city ?? '').trim();
      if (n && !names.has(n.toLowerCase())) names.set(n.toLowerCase(), n);
    }
    return [...names.values()].sort((a, b) => a.localeCompare(b, 'es'));
  }
}
