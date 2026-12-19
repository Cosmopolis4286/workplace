import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { publicProductWhere } from '../catalog/catalog.service';
import {
  buildWeeklyBuckets,
  totalsOf,
  weekStart,
  PilotRequestInput,
} from './pilot-metrics.util';
import { PilotQueryDto } from './dto/pilot.dto';

const MAX_REQUESTS = 20_000;
const DAY_MS = 86_400_000;
// Indicador del plan: actualizó su disponibilidad al menos una vez por semana.
const WEEKLY_UPDATE_DAYS = 7;

@Injectable()
export class PilotService {
  constructor(private readonly prisma: PrismaService) {}

  async metrics(dto: PilotQueryDto) {
    const weeks = dto.weeks ?? 4;
    const locality = dto.locality?.trim() || null;
    const now = new Date();
    const since = new Date(weekStart(now).getTime() - (weeks - 1) * 7 * DAY_MS);

    const [requests, commerces, localities] = await Promise.all([
      this.requests(locality, since),
      this.commerces(locality, now),
      this.localities(),
    ]);

    const buckets = buildWeeklyBuckets(requests, weeks, now);
    return {
      locality,
      weeks,
      generatedAt: now,
      requests: { ...totalsOf(buckets), weekly: buckets },
      commerces,
      localities,
    };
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
