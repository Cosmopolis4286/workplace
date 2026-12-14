import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  NOTIFICATIONS_FACADE,
  NotificationsFacade,
} from '../../engagement/notifications/notifications.facade';
import {
  SYSTEM_MODULES_FACADE,
  SystemModulesFacade,
} from '../../platform/system-modules/system-modules.facade';
import { PlanLimitsService } from './plan-limits.service';

// Mientras la solicitud sea reciente no se vuelve a avisar a los admins: evita
// que un usuario impaciente los llene de avisos iguales.
export const MODULE_REQUEST_COOLDOWN_DAYS = 7;

const REASON_TEXT = {
  PLAN: 'su plan no lo incluye',
  RUBRO: 'su rubro no lo permite',
} as const;

/**
 * El usuario no puede encender por su cuenta un módulo que el plan o el rubro no
 * incluyen (eso lo decide un admin). Aquí puede ver cuáles le faltan y por qué,
 * y pedir que se lo activen: se guarda la solicitud y se avisa a los admins.
 */
@Injectable()
export class ModuleRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly planLimits: PlanLimitsService,
    @Inject(SYSTEM_MODULES_FACADE)
    private readonly systemModules: SystemModulesFacade,
    @Inject(NOTIFICATIONS_FACADE)
    private readonly notifications: NotificationsFacade
  ) {}

  /** Módulos que le faltan al usuario, con el motivo y si ya los pidió. */
  async listLocked(userId: string) {
    const [locked, requests] = await Promise.all([
      this.planLimits.getLockedModules(userId),
      this.prisma.moduleRequest.findMany({
        where: { userId },
        select: { module: true, requestedAt: true },
      }),
    ]);
    const requestedAt = new Map(requests.map((r) => [r.module, r.requestedAt]));
    return {
      data: locked.map((l) => ({
        module: l.module,
        reason: l.reason,
        requestedAt: requestedAt.get(l.module) ?? null,
      })),
    };
  }

  async request(userId: string, module: string) {
    const [locked, selectable] = await Promise.all([
      this.planLimits.getLockedModules(userId),
      this.planLimits.getSelectableModules(userId),
    ]);
    const entry = locked.find((l) => l.module === module);
    if (!entry) {
      if (selectable.includes(module)) {
        throw new ConflictException(
          'Ese módulo ya está incluido en tu cuenta: actívalo en Módulos'
        );
      }
      throw new BadRequestException('Ese módulo no se puede solicitar');
    }

    const existing = await this.prisma.moduleRequest.findUnique({
      where: { userId_module: { userId, module } },
    });
    const cooldownMs = MODULE_REQUEST_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
    if (existing && Date.now() - existing.requestedAt.getTime() < cooldownMs) {
      return { data: { requestedAt: existing.requestedAt, notified: false } };
    }

    const now = new Date();
    await this.prisma.moduleRequest.upsert({
      where: { userId_module: { userId, module } },
      create: { userId, module, reason: entry.reason, requestedAt: now },
      update: { reason: entry.reason, requestedAt: now },
    });

    const [user, mod] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          firstName: true,
          lastName: true,
          commerce: { select: { name: true } },
        },
      }),
      this.prisma.systemModule.findUnique({
        where: { module },
        select: { label: true },
      }),
    ]);
    const who =
      user?.commerce?.name ||
      [user?.firstName, user?.lastName].filter(Boolean).join(' ') ||
      'un usuario';
    // Un fallo al avisar no debe tumbar la solicitud ya guardada.
    this.notifications
      .notifyAdminsPendingReview(
        `activar «${mod?.label ?? module}» a ${who} (${REASON_TEXT[entry.reason]})`,
        `/users/${userId}`
      )
      .catch(() => undefined);

    return { data: { requestedAt: now, notified: true } };
  }
}
