import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { GroupBuyingAccessLevel, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  PLATFORM_SETTINGS_FACADE,
  type PlatformSettingsFacade,
} from '../../platform/platform-settings/platform-settings.facade';
import {
  NOTIFICATIONS_FACADE,
  type NotificationsFacade,
} from '../../engagement/notifications/notifications.facade';

interface AuditLogger {
  log(params: Record<string, unknown>): Promise<void>;
}

const RANK: Record<GroupBuyingAccessLevel, number> = {
  NONE: 0,
  PARTICIPANT: 1,
  ORGANIZER: 2,
};

/**
 * Control de acceso de Compra Agrupada. Dos capas, ambas decididas por la
 * administración: el interruptor global del módulo (PlatformSetting
 * `groupBuying.enabled`) y el nivel de cada comercio (GroupBuyingAccess).
 * Sin fila = NONE.
 */
@Injectable()
export class GroupBuyingAccessService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PLATFORM_SETTINGS_FACADE)
    private readonly settings: PlatformSettingsFacade,
    @Inject(NOTIFICATIONS_FACADE)
    private readonly notifications: NotificationsFacade,
    @Inject('AUDIT_SERVICE') private readonly audit: AuditLogger
  ) {}

  async isEnabled() {
    return this.settings.isGroupBuyingEnabled();
  }

  async assertEnabled() {
    if (!(await this.isEnabled())) {
      throw new ForbiddenException(
        'Compra Agrupada no está disponible en este momento'
      );
    }
  }

  async getLevel(commerceId: string): Promise<GroupBuyingAccessLevel> {
    const row = await this.prisma.groupBuyingAccess.findUnique({
      where: { commerceId },
      select: { level: true },
    });
    return row?.level ?? GroupBuyingAccessLevel.NONE;
  }

  /** Módulo encendido + el comercio tiene al menos `needed`. */
  async assertAccess(commerceId: string, needed: GroupBuyingAccessLevel) {
    await this.assertEnabled();
    const level = await this.getLevel(commerceId);
    if (RANK[level] < RANK[needed]) {
      throw new ForbiddenException(
        needed === GroupBuyingAccessLevel.ORGANIZER
          ? 'Tu comercio no está habilitado para organizar campañas de Compra Agrupada. Solicita acceso a la administración.'
          : 'Tu comercio no está habilitado para participar en Compra Agrupada. Solicita acceso a la administración.'
      );
    }
    return level;
  }

  // ── Comercio ───────────────────────────────────────────────────────────────

  async getMine(commerceId: string) {
    const [enabled, row] = await Promise.all([
      this.isEnabled(),
      this.prisma.groupBuyingAccess.findUnique({ where: { commerceId } }),
    ]);
    return {
      enabled,
      level: row?.level ?? GroupBuyingAccessLevel.NONE,
      requestedLevel: row?.requestedLevel ?? null,
      requestedAt: row?.requestedAt ?? null,
      decisionReason:
        row && !row.requestedLevel && row.level === 'NONE'
          ? row.decisionReason
          : null,
    };
  }

  async requestAccess(
    commerceId: string,
    level: GroupBuyingAccessLevel,
    note?: string
  ) {
    await this.assertEnabled();
    if (level === GroupBuyingAccessLevel.NONE) {
      throw new BadRequestException('Elige participar u organizar');
    }
    const current = await this.getLevel(commerceId);
    if (RANK[current] >= RANK[level]) {
      throw new BadRequestException('Tu comercio ya tiene ese acceso');
    }
    await this.prisma.groupBuyingAccess.upsert({
      where: { commerceId },
      create: {
        commerceId,
        level: GroupBuyingAccessLevel.NONE,
        requestedLevel: level,
        requestNote: note || null,
        requestedAt: new Date(),
      },
      update: {
        requestedLevel: level,
        requestNote: note || null,
        requestedAt: new Date(),
      },
    });
    this.notifications
      .notifyAdminsPendingReview(
        'Acceso a Compra Agrupada',
        '/group-buying-admin'
      )
      .catch(() => undefined);
    return this.getMine(commerceId);
  }

  // ── Administración ──────────────────────────────────────────────────────────

  async listAccess(query: {
    status?: 'pending' | 'granted';
    search?: string;
    page: number;
    limit: number;
  }) {
    const where: Prisma.GroupBuyingAccessWhereInput = {};
    if (query.status === 'pending') where.requestedLevel = { not: null };
    if (query.status === 'granted')
      where.level = { in: ['PARTICIPANT', 'ORGANIZER'] };
    if (query.search) {
      where.commerce = {
        OR: [
          { name: { contains: query.search, mode: 'insensitive' } },
          {
            user: {
              email: { contains: query.search, mode: 'insensitive' },
            },
          },
        ],
      };
    }
    const [data, total] = await Promise.all([
      this.prisma.groupBuyingAccess.findMany({
        where,
        include: {
          commerce: {
            select: {
              id: true,
              name: true,
              city: true,
              user: { select: { id: true, email: true } },
            },
          },
        },
        orderBy: [{ requestedAt: 'desc' }, { updatedAt: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.groupBuyingAccess.count({ where }),
    ]);
    return {
      data,
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
    };
  }

  async setAccess(
    commerceId: string,
    level: GroupBuyingAccessLevel,
    adminId: string,
    reason: string
  ) {
    const commerce = await this.prisma.commerce.findUnique({
      where: { id: commerceId },
      select: { id: true, name: true },
    });
    if (!commerce) throw new NotFoundException('Comercio no encontrado');
    const previous = await this.getLevel(commerceId);

    await this.prisma.$transaction(async (tx) => {
      await tx.groupBuyingAccess.upsert({
        where: { commerceId },
        create: {
          commerceId,
          level,
          decidedById: adminId,
          decidedAt: new Date(),
          decisionReason: reason,
        },
        update: {
          level,
          requestedLevel: null,
          requestNote: null,
          requestedAt: null,
          decidedById: adminId,
          decidedAt: new Date(),
          decisionReason: reason,
        },
      });
      // Quitar el acceso deja sin efecto sus compromisos en campañas abiertas
      // (cancelar su propia participación ya es posible; esto evita que un
      // comercio sin permiso siga sumando volumen a un tramo de precio).
      if (level === GroupBuyingAccessLevel.NONE) {
        await tx.pledge.updateMany({
          where: {
            commerceId,
            cancelled: false,
            campaign: { status: 'OPEN' },
          },
          data: { cancelled: true },
        });
      }
    });

    await this.audit.log({
      userId: adminId,
      action: 'UPDATE',
      module: 'group-buying',
      entityId: commerceId,
      summary: `Acceso a Compra Agrupada de "${commerce.name}": ${previous} → ${level}`,
      details: { previous, level, reason },
    });
    this.notifications
      .notifyGroupBuyingAccessDecision(
        commerceId,
        level !== GroupBuyingAccessLevel.NONE,
        level,
        reason
      )
      .catch(() => undefined);
    return this.getMine(commerceId);
  }
}
