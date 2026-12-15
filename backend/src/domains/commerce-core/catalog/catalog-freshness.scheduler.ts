import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationsService } from '../../engagement/notifications/notifications.service';
import { publicProductWhere } from './catalog.service';

const DAY = 24 * 60 * 60 * 1000;
// Pasada una semana sin tocar el catálogo se avisa una vez; no se insiste
// hasta pasadas dos semanas desde el último aviso.
const STALE_AFTER_DAYS = 7;
const REPEAT_AFTER_DAYS = 14;
const BATCH = 200;

/**
 * Recuerda al comercio actualizar su disponibilidad. En un mercado pequeño un
 * catálogo viejo (“sí hay” cuando ya no hay) cuesta la confianza de los
 * primeros clientes, y la fecha de actualización se muestra públicamente.
 */
@Injectable()
export class CatalogFreshnessScheduler {
  private readonly logger = new Logger(CatalogFreshnessScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService
  ) {}

  // 10:07 en Caracas.
  @Cron('7 14 * * *')
  async handle() {
    try {
      const n = await this.sendReminders();
      if (n > 0) this.logger.log(`Avisos de catálogo desactualizado: ${n}`);
    } catch (error) {
      this.logger.error('Catalog freshness reminders failed:', error);
    }
  }

  /** Devuelve a cuántos comercios se avisó. */
  async sendReminders(now = new Date()): Promise<number> {
    const staleBefore = new Date(now.getTime() - STALE_AFTER_DAYS * DAY);
    const stale = await this.prisma.product.groupBy({
      by: ['commerceId'],
      where: publicProductWhere(),
      _max: { updatedAt: true },
      having: { updatedAt: { _max: { lt: staleBefore } } },
      orderBy: { commerceId: 'asc' },
      take: BATCH,
    });
    if (stale.length === 0) return 0;

    const commerces = await this.prisma.commerce.findMany({
      where: {
        id: { in: stale.map((s) => s.commerceId) },
        isPublic: true,
        user: { isActive: true },
      },
      select: { id: true, name: true, userId: true },
    });
    if (commerces.length === 0) return 0;

    const recent = await this.prisma.notification.findMany({
      where: {
        userId: { in: commerces.map((c) => c.userId) },
        title: NotificationsService.CATALOG_STALE_TITLE,
        createdAt: { gte: new Date(now.getTime() - REPEAT_AFTER_DAYS * DAY) },
      },
      select: { userId: true },
    });
    const alreadyAsked = new Set(recent.map((r) => r.userId));
    const lastUpdate = new Map(
      stale.map((s) => [s.commerceId, s._max.updatedAt])
    );

    let sent = 0;
    for (const c of commerces) {
      if (alreadyAsked.has(c.userId)) continue;
      alreadyAsked.add(c.userId); // un dueño con varias tiendas recibe un solo aviso
      const last = lastUpdate.get(c.id);
      const days = last
        ? Math.floor((now.getTime() - last.getTime()) / DAY)
        : STALE_AFTER_DAYS;
      await this.notifications
        .notifyCatalogStale(c.userId, c.name, days)
        .catch(() => undefined);
      sent++;
    }
    return sent;
  }
}
