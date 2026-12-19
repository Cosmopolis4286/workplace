import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { CommerceResolverService } from '../../../common/commerce-resolver/commerce-resolver.service';
import {
  NOTIFICATIONS_FACADE,
  type NotificationsFacade,
} from '../../engagement/notifications/notifications.facade';

/** Avisos por comercio y día: un aviso útil, no un canal de spam. */
export const STOCK_NOTICES_PER_DAY = 3;
/** Tope de seguidores a los que se les envía cada aviso. */
export const STOCK_NOTICE_MAX_RECIPIENTS = 500;
const CHUNK = 25;

/**
 * Avisos de disponibilidad: el comercio publica «llegaron cilindros de gas» y
 * quienes siguen a su dueño reciben una notificación con el enlace a la tienda.
 */
@Injectable()
export class StockNoticesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commerceResolver: CommerceResolverService,
    @Inject(NOTIFICATIONS_FACADE)
    private readonly notifications: NotificationsFacade
  ) {}

  async create(userId: string, text: string) {
    const commerceId = await this.commerceResolver.resolve(userId);
    const commerce = await this.prisma.commerce.findUnique({
      where: { id: commerceId },
      select: { id: true, name: true, slug: true, userId: true },
    });
    if (!commerce) throw new NotFoundException('Comercio no encontrado');

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const today = await this.prisma.stockNotice.count({
      where: { commerceId, createdAt: { gte: since } },
    });
    if (today >= STOCK_NOTICES_PER_DAY) {
      throw new HttpException(
        `Ya enviaste ${STOCK_NOTICES_PER_DAY} avisos en las últimas 24 horas. Intenta más tarde.`,
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    const followers = await this.prisma.follow.findMany({
      where: { followingId: commerce.userId },
      select: { followerId: true },
      orderBy: { createdAt: 'desc' },
      take: STOCK_NOTICE_MAX_RECIPIENTS,
    });

    let notified = 0;
    for (let i = 0; i < followers.length; i += CHUNK) {
      const results = await Promise.allSettled(
        followers.slice(i, i + CHUNK).map((f) =>
          this.notifications.createForUser(f.followerId, {
            type: NotificationType.ACTIVITY,
            title: `📣 ${commerce.name}`,
            message: text,
            link: commerce.slug ? `/loja/${commerce.slug}` : undefined,
            metadata: { commerceId, stockNotice: true },
          })
        )
      );
      notified += results.filter((r) => r.status === 'fulfilled').length;
    }

    const created = await this.prisma.stockNotice.create({
      data: { commerceId, text, notified },
    });
    return { data: created };
  }

  async listMine(userId: string) {
    const commerceId = await this.commerceResolver.resolve(userId);
    const [data, followers] = await Promise.all([
      this.prisma.stockNotice.findMany({
        where: { commerceId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.prisma.commerce
        .findUnique({ where: { id: commerceId }, select: { userId: true } })
        .then((c) =>
          c ? this.prisma.follow.count({ where: { followingId: c.userId } }) : 0
        ),
    ]);
    return { data, meta: { followers, perDay: STOCK_NOTICES_PER_DAY } };
  }
}
