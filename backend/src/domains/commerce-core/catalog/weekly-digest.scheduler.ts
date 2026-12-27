import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ProductStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationsService } from '../../engagement/notifications/notifications.service';
import { WeeklyOffer, weeklyPicksFor } from './weekly-picks.util';

const DAY = 24 * 60 * 60 * 1000;
const MAX_OFFERS = 500;
const MAX_USERS = 1000;
// Un resumen por persona cada semana: si ya recibió uno hace menos de 6 días, no.
const MIN_DAYS_BETWEEN = 6;

function addTo(map: Map<string, Set<string>>, key: string, value: string) {
  const set = map.get(key) ?? new Set<string>();
  set.add(value);
  map.set(key, set);
}

/**
 * Resumen semanal personalizado: las ofertas vigentes en los productos que la
 * persona guardó como favoritos y en las tiendas que sigue, en un solo aviso
 * (no uno por oferta). Sin ofertas que le importen no se manda nada.
 */
@Injectable()
export class WeeklyDigestScheduler {
  private readonly logger = new Logger(WeeklyDigestScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService
  ) {}

  // Sábados 10:00 en Caracas (14:00 UTC): a tiempo para la compra del fin de semana.
  @Cron('0 14 * * 6')
  async handle() {
    try {
      const n = await this.send();
      if (n > 0) this.logger.log(`Resúmenes semanales enviados: ${n}`);
    } catch (error) {
      this.logger.error('Weekly digest failed:', error);
    }
  }

  /** Devuelve cuántas personas recibieron su resumen. */
  async send(now = new Date()): Promise<number> {
    const products = await this.prisma.product.findMany({
      where: {
        forSale: true,
        status: ProductStatus.AVAILABLE,
        compareAtPrice: { not: null },
        commerce: { isPublic: true, user: { isActive: true } },
        OR: [{ offerEndsAt: null }, { offerEndsAt: { gt: now } }],
      },
      select: {
        id: true,
        name: true,
        price: true,
        compareAtPrice: true,
        commerce: {
          select: {
            name: true,
            userId: true,
            settings: { select: { currency: true } },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: MAX_OFFERS,
    });
    const offers: WeeklyOffer[] = products.map((p) => ({
      id: p.id,
      name: p.name,
      commerceName: p.commerce.name,
      ownerId: p.commerce.userId,
      currency: p.commerce.settings?.currency ?? null,
      price: Number(p.price),
      compareAtPrice: Number(p.compareAtPrice),
    }));
    if (offers.length === 0) return 0;

    const [favorites, follows] = await Promise.all([
      this.prisma.productFavorite.findMany({
        where: { productId: { in: offers.map((o) => o.id) } },
        select: { userId: true, productId: true },
        take: MAX_USERS * 20,
      }),
      this.prisma.follow.findMany({
        where: {
          followingId: { in: [...new Set(offers.map((o) => o.ownerId))] },
        },
        select: { followerId: true, followingId: true },
        take: MAX_USERS * 20,
      }),
    ]);
    const favBy = new Map<string, Set<string>>();
    for (const f of favorites) addTo(favBy, f.userId, f.productId);
    const followBy = new Map<string, Set<string>>();
    for (const f of follows) addTo(followBy, f.followerId, f.followingId);

    const candidates = [...new Set([...favBy.keys(), ...followBy.keys()])];
    if (candidates.length === 0) return 0;
    const users = await this.prisma.user.findMany({
      where: { id: { in: candidates.slice(0, MAX_USERS) }, isActive: true },
      select: { id: true },
    });
    const recent = await this.prisma.notification.findMany({
      where: {
        userId: { in: users.map((u) => u.id) },
        title: NotificationsService.WEEKLY_DIGEST_TITLE,
        createdAt: { gte: new Date(now.getTime() - MIN_DAYS_BETWEEN * DAY) },
      },
      select: { userId: true },
    });
    const already = new Set(recent.map((r) => r.userId));

    let sent = 0;
    for (const u of users) {
      if (already.has(u.id)) continue;
      const { picks, total } = weeklyPicksFor(
        offers,
        favBy.get(u.id) ?? new Set(),
        followBy.get(u.id) ?? new Set()
      );
      if (picks.length === 0) continue;
      await this.notifications
        .notifyWeeklyDigest(u.id, { picks, total })
        .catch(() => undefined);
      sent++;
    }
    return sent;
  }
}
