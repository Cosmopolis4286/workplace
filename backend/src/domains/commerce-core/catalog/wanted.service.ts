import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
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
import { publicTextProblem } from '../../../common/utils/content-screen.util';
import { wantedKeywords } from './wanted.util';

export const WANTED_OPEN_PER_USER = 3;
export const WANTED_DAYS = 7;
/** Comercios a los que se avisa por cada publicación. */
export const WANTED_MAX_ALERTS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * «Se busca»: convierte una necesidad del comprador en un aviso a los comercios
 * del municipio que venden algo parecido, y le devuelve sus respuestas.
 */
@Injectable()
export class WantedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commerceResolver: CommerceResolverService,
    @Inject(NOTIFICATIONS_FACADE)
    private readonly notifications: NotificationsFacade
  ) {}

  async create(
    userId: string,
    dto: { text: string; municipality?: string; parish?: string }
  ) {
    // El texto se difunde a comercios y prestadores: sin groserías, política,
    // religión, enlaces ni datos de contacto.
    const problem = publicTextProblem(dto.text);
    if (problem) throw new BadRequestException(problem);

    const open = await this.prisma.wantedPost.count({
      where: { userId, status: 'OPEN', expiresAt: { gt: new Date() } },
    });
    if (open >= WANTED_OPEN_PER_USER) {
      throw new HttpException(
        `Ya tienes ${WANTED_OPEN_PER_USER} búsquedas abiertas. Cierra una para publicar otra.`,
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { municipality: true, parish: true },
    });
    const municipality = dto.municipality || user?.municipality || null;
    const parish =
      dto.parish || (dto.municipality ? null : user?.parish) || null;
    if (!municipality) {
      throw new ConflictException(
        'Indica tu municipio para que los comercios cercanos te vean.'
      );
    }

    const post = await this.prisma.wantedPost.create({
      data: {
        userId,
        text: dto.text,
        municipality,
        parish,
        expiresAt: new Date(Date.now() + WANTED_DAYS * DAY_MS),
      },
    });

    await this.alertCommerces(post.id, post.text, municipality, userId);
    return { data: post };
  }

  /**
   * Avisa a quienes ofrecen algo parecido en el municipio: comercios con un
   * producto de nombre parecido y prestadores con un servicio activo cuyo
   * nombre, descripción o etiquetas coinciden. Una persona recibe un solo aviso
   * aunque coincida por las dos vías, y el total se limita a WANTED_MAX_ALERTS.
   */
  private async alertCommerces(
    postId: string,
    text: string,
    municipality: string,
    buyerId: string
  ) {
    const words = wantedKeywords(text);
    if (!words.length) return;
    const [commerces, services] = await Promise.all([
      this.prisma.commerce.findMany({
        where: {
          isPublic: true,
          municipality: { equals: municipality, mode: 'insensitive' },
          userId: { not: buyerId },
          products: {
            some: {
              OR: words.map((w) => ({
                name: { contains: w, mode: 'insensitive' as const },
              })),
            },
          },
        },
        select: { userId: true, name: true },
        take: WANTED_MAX_ALERTS,
      }),
      this.prisma.service.findMany({
        where: {
          status: 'ACTIVE',
          userId: { not: buyerId },
          user: {
            isActive: true,
            municipality: { equals: municipality, mode: 'insensitive' },
          },
          OR: words.flatMap((w) => [
            { name: { contains: w, mode: 'insensitive' as const } },
            { description: { contains: w, mode: 'insensitive' as const } },
            { tags: { has: w } },
          ]),
        },
        select: {
          userId: true,
          user: { select: { commerce: { select: { id: true } } } },
        },
        take: WANTED_MAX_ALERTS,
      }),
    ]);

    const alerts = new Map<string, { title: string; link: string }>();
    for (const c of commerces) {
      alerts.set(c.userId, {
        title: '🔎 Alguien busca algo que vendes',
        link: '/my-store',
      });
    }
    for (const sv of services) {
      if (alerts.has(sv.userId)) continue;
      alerts.set(sv.userId, {
        title: '🔎 Alguien busca un servicio como el tuyo',
        // Solo quien tiene comercio puede responder desde «Mi tienda».
        link: sv.user.commerce ? '/my-store' : '/service-requests',
      });
    }

    await Promise.allSettled(
      [...alerts.entries()].slice(0, WANTED_MAX_ALERTS).map(([userId, a]) =>
        this.notifications.createForUser(userId, {
          type: NotificationType.ACTIVITY,
          title: a.title,
          message: text,
          link: a.link,
          metadata: { wantedPostId: postId },
        })
      )
    );
  }

  /** Búsquedas del comprador con los comercios que respondieron. */
  async listMine(userId: string) {
    const data = await this.prisma.wantedPost.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: {
        responses: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            message: true,
            createdAt: true,
            commerce: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });
    return { data };
  }

  async close(userId: string, id: string) {
    const post = await this.prisma.wantedPost.findUnique({
      where: { id },
      select: { userId: true },
    });
    if (!post) throw new NotFoundException('Búsqueda no encontrada');
    if (post.userId !== userId) throw new ForbiddenException();
    await this.prisma.wantedPost.update({
      where: { id },
      data: { status: 'CLOSED' },
    });
    return { ok: true };
  }

  /** Lo que ve un comercio: búsquedas abiertas de su municipio (parroquia primero). */
  async feed(userId: string) {
    const commerceId = await this.commerceResolver.resolve(userId);
    const commerce = await this.prisma.commerce.findUnique({
      where: { id: commerceId },
      select: { municipality: true, parish: true, userId: true },
    });
    if (!commerce?.municipality)
      return { data: [], meta: { needsLocation: true } };

    const rows = await this.prisma.wantedPost.findMany({
      where: {
        status: 'OPEN',
        expiresAt: { gt: new Date() },
        municipality: { equals: commerce.municipality, mode: 'insensitive' },
        userId: { not: commerce.userId },
      },
      orderBy: { createdAt: 'desc' },
      take: 40,
      select: {
        id: true,
        text: true,
        parish: true,
        createdAt: true,
        responses: { where: { commerceId }, select: { id: true } },
      },
    });
    const mine = (commerce.parish ?? '').toLowerCase();
    const data = rows
      .map((r) => ({
        id: r.id,
        text: r.text,
        parish: r.parish,
        createdAt: r.createdAt,
        responded: r.responses.length > 0,
      }))
      .sort(
        (a, b) =>
          Number((b.parish ?? '').toLowerCase() === mine) -
          Number((a.parish ?? '').toLowerCase() === mine)
      );
    return { data, meta: { needsLocation: false } };
  }

  async respond(userId: string, postId: string, message?: string) {
    const problem = message ? publicTextProblem(message) : null;
    if (problem) throw new BadRequestException(problem);
    const commerceId = await this.commerceResolver.resolve(userId);
    const [commerce, post] = await Promise.all([
      this.prisma.commerce.findUnique({
        where: { id: commerceId },
        select: { name: true, slug: true, userId: true },
      }),
      this.prisma.wantedPost.findUnique({ where: { id: postId } }),
    ]);
    if (!commerce) throw new NotFoundException('Comercio no encontrado');
    if (!post || post.status !== 'OPEN' || post.expiresAt <= new Date()) {
      throw new NotFoundException('Esta búsqueda ya no está abierta');
    }
    if (post.userId === commerce.userId) {
      throw new ForbiddenException('No puedes responder tu propia búsqueda');
    }
    const existing = await this.prisma.wantedResponse.findUnique({
      where: { postId_commerceId: { postId, commerceId } },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('Ya respondiste esta búsqueda');
    }

    const created = await this.prisma.wantedResponse.create({
      data: { postId, commerceId, message: message || null },
    });
    await this.notifications
      .createForUser(post.userId, {
        type: NotificationType.ACTIVITY,
        title: `✅ ${commerce.name} tiene lo que buscas`,
        message: message || post.text,
        link: commerce.slug ? `/loja/${commerce.slug}` : '/se-busca',
        metadata: { wantedPostId: postId, commerceId },
      })
      .catch(() => undefined);
    return { data: created };
  }
}
