import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  normalizeAlertQuery,
  textMatchesAlert,
} from '../../../common/utils/alert-match.util';
import {
  NOTIFICATIONS_FACADE,
  type NotificationsFacade,
} from '../notifications/notifications.facade';

export const COMMUNITY_ALERTS_PER_USER = 5;
export const COMMUNITY_ALERT_MIN = 3;
export const COMMUNITY_ALERT_MAX = 80;
/** Cuántos vecinos se avisan como máximo por publicación. */
export const COMMUNITY_ALERT_MAX_NOTIFIED = 100;
const ALERT_CANDIDATES = 1000;

export interface AlertablePost {
  id: string;
  title: string;
  body: string | null;
  municipality: string;
  parish?: string | null;
  authorId: string;
}

/** Un vecino recibe un solo aviso por publicación aunque varias de sus alertas coincidan. */
export function alertTargets(
  alerts: { id: string; userId: string; query: string }[],
  post: Pick<AlertablePost, 'title' | 'body'>,
  limit = COMMUNITY_ALERT_MAX_NOTIFIED
): { userId: string; alertId: string; query: string }[] {
  const out = new Map<
    string,
    { userId: string; alertId: string; query: string }
  >();
  for (const a of alerts) {
    if (out.has(a.userId)) continue;
    if (!textMatchesAlert([post.title, post.body], a.query)) continue;
    out.set(a.userId, { userId: a.userId, alertId: a.id, query: a.query });
    if (out.size >= limit) break;
  }
  return [...out.values()];
}

const alertSelect = {
  id: true,
  query: true,
  municipality: true,
  parish: true,
  createdAt: true,
} as const;

/** «Avísame cuando publiquen X en mi zona»: búsquedas guardadas de los vecinos. */
@Injectable()
export class CommunityAlertsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATIONS_FACADE)
    private readonly notifications: NotificationsFacade
  ) {}

  async list(userId: string) {
    const data = await this.prisma.communityAlert.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: alertSelect,
    });
    return { data, max: COMMUNITY_ALERTS_PER_USER };
  }

  /** Idempotente: guardar dos veces la misma búsqueda en la misma zona devuelve la que ya existe. */
  async create(
    userId: string,
    rawQuery: string,
    rawMunicipality: string,
    rawParish = ''
  ) {
    const query = normalizeAlertQuery(rawQuery);
    const municipality = rawMunicipality.replace(/\s+/g, ' ').trim();
    if (
      query.length < COMMUNITY_ALERT_MIN ||
      query.length > COMMUNITY_ALERT_MAX
    )
      throw new BadRequestException(
        `Escribe entre ${COMMUNITY_ALERT_MIN} y ${COMMUNITY_ALERT_MAX} caracteres.`
      );
    if (!municipality || municipality.length > COMMUNITY_ALERT_MAX)
      throw new BadRequestException('Indica la zona de la alerta.');
    // Vacío = todo el municipio.
    const parish = (rawParish ?? '').replace(/\s+/g, ' ').trim();
    if (parish.length > COMMUNITY_ALERT_MAX)
      throw new BadRequestException('La parroquia es demasiado larga.');
    const existing = await this.prisma.communityAlert.findUnique({
      where: {
        userId_municipality_parish_query: {
          userId,
          municipality,
          parish,
          query,
        },
      },
      select: alertSelect,
    });
    if (existing) return { data: existing };
    const count = await this.prisma.communityAlert.count({ where: { userId } });
    if (count >= COMMUNITY_ALERTS_PER_USER)
      throw new ConflictException(
        `Ya tienes ${COMMUNITY_ALERTS_PER_USER} alertas. Quita una para guardar otra.`
      );
    const data = await this.prisma.communityAlert.create({
      data: { userId, municipality, parish, query },
      select: alertSelect,
    });
    return { data };
  }

  async remove(userId: string, id: string) {
    const { count } = await this.prisma.communityAlert.deleteMany({
      where: { id, userId },
    });
    if (!count) throw new NotFoundException('Alerta no encontrada');
  }

  /** Avisa a quienes guardaron una búsqueda que esta publicación cumple. Nunca lanza: es un extra. */
  notifyNewPost(post: AlertablePost): void {
    Promise.resolve()
      .then(async () => {
        const alerts = await this.prisma.communityAlert.findMany({
          where: {
            municipality: { equals: post.municipality, mode: 'insensitive' },
            userId: { not: post.authorId },
            // Sin parroquia = todo el municipio; con parroquia, solo si es la de la publicación.
            OR: [
              { parish: '' },
              ...(post.parish?.trim()
                ? [
                    {
                      parish: {
                        equals: post.parish.trim(),
                        mode: 'insensitive' as const,
                      },
                    },
                  ]
                : []),
            ],
          },
          take: ALERT_CANDIDATES,
          select: { id: true, userId: true, query: true },
        });
        const targets = alertTargets(alerts, post);
        if (!targets.length) return;
        await Promise.allSettled(
          targets.map((t) =>
            this.notifications.createForUser(t.userId, {
              type: NotificationType.ACTIVITY,
              title: 'Nuevo en tu zona: coincide con tu alerta',
              message: `${post.title} — «${t.query}»`,
              color: 'blue',
              link: `/nexo/${post.id}`,
              metadata: {
                communityPostId: post.id,
                communityAlertId: t.alertId,
              },
            })
          )
        );
        await this.prisma.communityAlert.updateMany({
          where: { id: { in: targets.map((t) => t.alertId) } },
          data: { lastNotifiedAt: new Date() },
        });
      })
      .catch(() => undefined);
  }
}
