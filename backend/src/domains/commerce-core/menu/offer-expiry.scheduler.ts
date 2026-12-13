import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { NotificationType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationsService } from '../../engagement/notifications/notifications.service';

interface ExpiredOffer {
  id: string;
  name: string;
  commerceId: string;
  price: unknown;
}

// Cierra las ofertas vencidas: el precio de venta vuelve al precio anterior y
// la oferta se quita. Es una sola sentencia atómica (compara y escribe a la
// vez), así que dos ejecuciones simultáneas no pueden aplicar el cambio dos veces.
@Injectable()
export class OfferExpiryScheduler {
  private readonly logger = new Logger(OfferExpiryScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService
  ) {}

  @Cron('*/5 * * * *')
  async handleExpiredOffers() {
    try {
      const n = await this.expireOffers();
      if (n > 0) this.logger.log(`Ofertas vencidas cerradas: ${n}`);
    } catch (error) {
      this.logger.error('Offer expiry failed:', error);
    }
  }

  async expireOffers(now = new Date()): Promise<number> {
    const rows = await this.prisma.$queryRaw<ExpiredOffer[]>`
      UPDATE "products"
      SET "price" = "compareAtPrice",
          "compareAtPrice" = NULL,
          "offerEndsAt" = NULL,
          "updatedAt" = ${now}
      WHERE "id" IN (
        SELECT "id" FROM "products"
        WHERE "offerEndsAt" <= ${now}
          AND "compareAtPrice" IS NOT NULL
        ORDER BY "offerEndsAt"
        LIMIT 500
      )
      RETURNING "id", "name", "commerceId", "price"`;
    // Una oferta sin precio anterior solo conserva una fecha huérfana: limpiarla.
    await this.prisma.product.updateMany({
      where: { offerEndsAt: { lte: now }, compareAtPrice: null },
      data: { offerEndsAt: null },
    });
    if (rows.length > 0) await this.notifyOwners(rows);
    return rows.length;
  }

  private async notifyOwners(rows: ExpiredOffer[]) {
    const commerces = await this.prisma.commerce.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.commerceId))] } },
      select: { id: true, userId: true },
    });
    const owner = new Map(commerces.map((c) => [c.id, c.userId]));
    const byOwner = new Map<string, string[]>();
    for (const r of rows) {
      const userId = owner.get(r.commerceId);
      if (!userId) continue;
      byOwner.set(userId, [...(byOwner.get(userId) ?? []), r.name]);
    }
    for (const [userId, names] of byOwner) {
      const shown = names.slice(0, 3).join(', ');
      const extra = names.length > 3 ? ` y ${names.length - 3} más` : '';
      await this.notifications
        .createForUser(
          userId,
          {
            type: NotificationType.SYSTEM,
            icon: 'TagIcon',
            color: 'orange',
            title: 'Terminó una oferta',
            message: `${shown}${extra}: el precio volvió al precio anterior.`,
            link: '/menu',
          },
          { push: false }
        )
        .catch((e) =>
          this.logger.warn(`Aviso de fin de oferta falló: ${String(e)}`)
        );
    }
  }
}
