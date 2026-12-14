import { Inject, Injectable, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  Role,
  ServiceStatus,
  JobStatus,
  SellerStatementStatus,
} from '@prisma/client';
import {
  SystemModulesFacade,
  SYSTEM_MODULES_FACADE,
} from '../../platform/system-modules/system-modules.facade';
import { PlanLimitsFacade, PlanLimits } from './plan-limits.facade';
import { CapabilitiesService } from '../../../common/capabilities/capabilities.service';
import { rubroModuleCeiling } from '../../../common/capabilities/module-requirements';

// AppModule ya no es un union type cerrado — el catálogo de módulos de
// negocio ahora es dinámico (tabla SystemModule, isBusinessModule=true),
// gerenciable por un admin sin tocar código. Ver SystemModulesService.
export type AppModule = string;
export type { PlanLimits };

const UNLIMITED_LIMITS_BASE = {
  maxProducts: -1,
  maxEmployees: -1,
  maxBranches: -1,
  maxOrders: -1,
  maxStorage: -1,
  maxServices: -1,
  maxServiceRequests: -1,
  maxJobs: -1,
  planName: 'Sin límite',
  categoryName: null as string | null,
};

// Free-tier fallback when no active subscription exists
const FREE_MODULES = [
  'dashboard',
  'menu',
  'orders',
  'customers',
  // Inventario es otra vista del stock que ya se maneja en Menú: se cobra por
  // límites (productos/pedidos), no escondiendo la vista.
  'inventory',
  'settings',
  'notifications',
  // Un freelancer sin plan sigue necesitando poder operar su negocio básico:
  // publicar servicios, recibir solicitudes y ver su billetera. Los límites
  // reales del tier gratuito (cantidad de servicios/solicitudes) se aplican
  // aparte vía assertServiceLimit/assertServiceRequestLimit, no ocultando el módulo.
  'services',
  'service_requests',
  'wallets',
  // Fiado (cuentas por cobrar): en las bodegas es el día a día; va en Gratis.
  'accounts',
];
// "Techo" mínimo de un FREELANCER/SERVICE_PROVIDER, sin importar qué
// UserCategory eligió — la categoría describe QUÉ vende (comida, diseño,
// plomería...), no CÓMO opera (con o sin Commerce físico). Categorías como
// "Comida"/"Comercio" tienen un allowedModules pensado 100% para comercio
// físico (menu/inventory/orders), porque nacieron asumiendo que todo usuario
// ahí es COMMERCE — pero un freelancer que vende comida a domicilio sin
// local también puede elegir esa categoría (ver seed.js, comidarapida@demo.com).
// Sin esto, ese caso quedaba con un sidebar vacío de "services" aunque su
// plan sí lo incluyera, porque intersectWithCategory() nunca se lo otorgaba.
// Unión (no reemplazo) con category.allowedModules: un COMMERCE en la misma
// categoría no gana nada nuevo, solo se amplía el techo para quien no tiene
// Commerce.
// "appointments" NO va acá a propósito, aunque suene a "cita de servicio
// profesional": el modelo Appointment real es reserva de MESA de restaurante
// (tableNumber/partySize, commerceId obligatorio) — un FREELANCER nunca
// puede usarlo (permiso exclusivo del perfil BUSINESS). La agenda de un FREELANCER vive
// en ServiceRequest.preferredDate, no en este módulo.
const SERVICE_PROVIDER_BASE_MODULES = ['services', 'service_requests', 'jobs'];

const FREE_LIMITS: PlanLimits = {
  maxProducts: 10,
  maxEmployees: 1,
  maxBranches: 1,
  maxOrders: 30,
  maxStorage: 0,
  maxServices: 3,
  maxServiceRequests: -1,
  maxJobs: 3,
  enabledModules: FREE_MODULES,
  effectiveModules: FREE_MODULES,
  planName: 'Sin plan',
  categoryName: null,
};

@Injectable()
export class PlanLimitsService implements PlanLimitsFacade {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(SYSTEM_MODULES_FACADE)
    private readonly systemModulesService: SystemModulesFacade,
    private readonly capabilities: CapabilitiesService
  ) {}

  // ─── Core: plan limits + effective modules ──────────────────────────────────

  async getPlanLimits(userId: string): Promise<PlanLimits> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, categoryId: true, subcategoryId: true },
    });

    // Global kill-switch applies to EVERYONE, including SUPERADMIN — it's a
    // maintenance/feature-flag layer, not an RBAC concern.
    const globallyDisabled =
      await this.systemModulesService.getDisabledModules();

    // ADMIN/SUPERADMIN/NORMAL: unrestricted by plan/category
    if (
      user?.role === Role.SUPERADMIN ||
      user?.role === Role.ADMIN ||
      user?.role === Role.NORMAL
    ) {
      const allModules = await this.systemModulesService.listBusinessModules();
      return {
        ...UNLIMITED_LIMITS_BASE,
        enabledModules: allModules,
        effectiveModules: allModules.filter(
          (m) => !globallyDisabled.includes(m)
        ),
      };
    }

    // Plan vigente: la suscripción activa o, sin ella, el plan gratuito de
    // la base (el mismo que ve quien se suscribe a "Gratis").
    const sub = await this.currentPlan(userId);

    const planModules = sub?.plan.enabledModules ?? FREE_MODULES;
    const planLimitsBase = sub
      ? {
          maxProducts: sub.plan.maxProducts,
          maxEmployees: sub.plan.maxEmployees,
          maxBranches: sub.plan.maxBranches,
          maxOrders: sub.plan.maxOrders,
          maxStorage: sub.plan.maxStorage,
          maxServices: sub.plan.maxServices,
          maxServiceRequests: sub.plan.maxServiceRequests,
          maxJobs: sub.plan.maxJobs,
          enabledModules: sub.plan.enabledModules,
          planName: sub.plan.name,
        }
      : {
          maxProducts: FREE_LIMITS.maxProducts,
          maxEmployees: FREE_LIMITS.maxEmployees,
          maxBranches: FREE_LIMITS.maxBranches,
          maxOrders: FREE_LIMITS.maxOrders,
          maxStorage: FREE_LIMITS.maxStorage,
          maxServices: FREE_LIMITS.maxServices,
          maxServiceRequests: FREE_LIMITS.maxServiceRequests,
          maxJobs: FREE_LIMITS.maxJobs,
          enabledModules: FREE_MODULES,
          planName: FREE_LIMITS.planName,
        };

    // Intersect with category allowed modules
    const categoryFiltered = await this.intersectWithCategory(
      planModules,
      user?.categoryId ?? null,
      userId,
      user?.subcategoryId ?? null
    );

    // Intersect with the commerce's own self-service opt-outs
    const commercePreferenceFiltered =
      await this.intersectWithCommercePreference(categoryFiltered, userId);

    // Finally, the global kill-switch — overrides everything above
    const effectiveModules = commercePreferenceFiltered.filter(
      (m) => !globallyDisabled.includes(m)
    );

    return {
      ...planLimitsBase,
      effectiveModules,
      // Nombre del rubro siempre que tenga uno: lo usan el mensaje de
      // assertModuleAccess y las etiquetas del sidebar ("Menú" en Comida).
      categoryName: user?.categoryId
        ? ((
            await this.prisma.userCategory.findUnique({
              where: { id: user.categoryId },
              select: { name: true },
            })
          )?.name ?? null)
        : null,
    };
  }

  /**
   * Modules the commerce's plan + category grant, after the global kill-switch
   * but BEFORE the commerce's own self-service opt-outs — i.e. the full set of
   * checkboxes available to toggle in the self-service modules page.
   */
  async getSelectableModules(userId: string): Promise<string[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, categoryId: true, subcategoryId: true },
    });
    const globallyDisabled =
      await this.systemModulesService.getDisabledModules();

    if (
      user?.role === Role.SUPERADMIN ||
      user?.role === Role.ADMIN ||
      user?.role === Role.NORMAL
    ) {
      const allModules = await this.systemModulesService.listBusinessModules();
      return allModules.filter((m) => !globallyDisabled.includes(m));
    }

    const sub = await this.currentPlan(userId);
    const planModules = sub?.plan.enabledModules ?? FREE_MODULES;
    const categoryFiltered = await this.intersectWithCategory(
      planModules,
      user?.categoryId ?? null,
      userId,
      user?.subcategoryId ?? null
    );
    return categoryFiltered.filter((m) => !globallyDisabled.includes(m));
  }

  /**
   * Módulos de negocio que el usuario NO tiene y por qué: 'PLAN' si su plan no
   * los incluye, 'RUBRO' si el plan sí pero su categoría no. Los apagados para
   * todos (kill-switch global) no se listan: no se pueden pedir. Admins y
   * usuarios NORMAL lo tienen todo.
   */
  async getLockedModules(
    userId: string
  ): Promise<{ module: string; reason: 'PLAN' | 'RUBRO' }[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (
      user?.role === Role.SUPERADMIN ||
      user?.role === Role.ADMIN ||
      user?.role === Role.NORMAL
    ) {
      return [];
    }
    const [business, globallyDisabled, selectable, sub] = await Promise.all([
      this.systemModulesService.listBusinessModules(),
      this.systemModulesService.getDisabledModules(),
      this.getSelectableModules(userId),
      this.currentPlan(userId),
    ]);
    const planModules = sub?.plan.enabledModules ?? FREE_MODULES;
    return business
      .filter((m) => !globallyDisabled.includes(m) && !selectable.includes(m))
      .map((module) => ({
        module,
        reason: planModules.includes(module) ? 'RUBRO' : 'PLAN',
      }));
  }

  // plan.enabledModules ∩ category.allowedModules — el techo de RUBRO/PLAN,
  // nada más. El PAPEL (comercio vs. profesional) ya no se filtra acá: lo
  // decide la matriz de permisos (employees:*, cash:*... solo los concede el
  // perfil BUSINESS), y NavigationService/ModuleAccessGuard combinan ambas
  // capas. Antes se restaba MODULE_ACCOUNT_TYPE cuando accountType ===
  // 'FREELANCER': una tercera fuente de "quién es comercio" que además
  // listaba claves inexistentes en system_modules.
  //
  // Único ajuste por perfil: quien tiene un perfil PROFESSIONAL ACTIVE suma
  // el techo de servicios (SERVICE_PROVIDER_BASE_MODULES) aunque su
  // categoría no lo traiga. Se evalúa por perfil (CapabilitiesService), no
  // por accountType colapsado: un usuario BUSINESS + PROFESSIONAL también lo
  // recibe (antes BUSINESS "ganaba" y lo perdía).
  private async intersectWithCategory(
    planModules: string[],
    categoryId: string | null,
    userId: string,
    subcategoryId: string | null = null
  ): Promise<string[]> {
    if (!categoryId) return planModules;

    const [category, subcategory] = await Promise.all([
      this.prisma.userCategory.findUnique({
        where: { id: categoryId },
        select: { allowedModules: true },
      }),
      subcategoryId
        ? this.prisma.userSubcategory.findUnique({
            where: { id: subcategoryId },
            select: { allowedModules: true, categoryId: true },
          })
        : null,
    ]);

    // La subcategoría define su propio techo si tiene uno (y es del rubro).
    const ceiling = rubroModuleCeiling(
      category,
      subcategory?.categoryId === categoryId ? subcategory : null
    );
    // Rubro sin allowedModules definidos: no restringe nada.
    if (!category || ceiling.length === 0) return planModules;

    let categoryModules = ceiling;
    if (await this.capabilities.has(userId, 'HAS_PROFESSIONAL_PROFILE')) {
      categoryModules = [
        ...new Set([...categoryModules, ...SERVICE_PROVIDER_BASE_MODULES]),
      ];
    }

    return planModules.filter((m) => categoryModules.includes(m));
  }

  // Removes modules the commerce itself chose to hide from its own sidebar.
  // Self-service only restricts further — it can never grant access beyond
  // what the plan/category already allow.
  private async intersectWithCommercePreference(
    modules: string[],
    userId: string
  ): Promise<string[]> {
    // Un comercio guarda lo que oculta en CommerceSettings; un profesional sin
    // comercio, en FreelancerSettings (la pantalla Módulos escribe ahí). Antes
    // solo se leía lo primero: para un profesional puro, ocultar un módulo no
    // hacía nada. Un híbrido tiene ambos y se suman.
    const [commerce, freelancer] = await Promise.all([
      this.prisma.commerce.findUnique({
        where: { userId },
        select: { settings: { select: { disabledModules: true } } },
      }),
      this.prisma.freelancerSettings.findUnique({
        where: { userId },
        select: { disabledModules: true },
      }),
    ]);
    const disabled = [
      ...(commerce?.settings?.disabledModules ?? []),
      ...(freelancer?.disabledModules ?? []),
    ];
    if (disabled.length === 0) return modules;
    return modules.filter((m) => !disabled.includes(m));
  }

  /**
   * Plan que rige al usuario: el de su suscripción ACTIVE/TRIAL o, si no
   * tiene, el plan gratuito activo de la base (precio 0, menor sortOrder).
   * Antes "sin suscripción" usaba límites fijos en código (10 productos, 30
   * pedidos) distintos de los del plan "Gratis" (20/50) y que el admin no
   * podía editar. FREE_LIMITS queda solo si no existe ningún plan gratuito.
   */
  private async currentPlan(userId: string) {
    const sub = await this.prisma.subscription.findFirst({
      where: { userId, status: { in: ['ACTIVE', 'TRIAL'] } },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    });
    if (sub) return sub;
    const freePlan = await this.prisma.plan.findFirst({
      where: { status: 'ACTIVE', price: 0 },
      orderBy: { sortOrder: 'asc' },
    });
    return freePlan ? { plan: freePlan } : null;
  }

  // ─── Module access ──────────────────────────────────────────────────────────

  hasModule(limits: PlanLimits, module: string): boolean {
    return limits.effectiveModules.includes(module);
  }

  async assertModuleAccess(userId: string, module: string) {
    const limits = await this.getPlanLimits(userId);
    if (!this.hasModule(limits, module)) {
      // errorCode + module: la pantalla distingue "súbete de plan" (acción
      // posible) de "tu rubro no lo usa" (no hay nada que hacer) en vez de
      // mostrar el texto crudo en un banner rojo.
      const inPlan = limits.enabledModules.includes(module);
      if (!inPlan) {
        throw new ForbiddenException({
          statusCode: 403,
          error: 'Forbidden',
          message: `El módulo "${module}" no está incluido en tu plan "${limits.planName}". Actualiza tu plan para acceder.`,
          errorCode: 'MODULE_NOT_IN_PLAN',
          module,
        });
      } else {
        throw new ForbiddenException({
          statusCode: 403,
          error: 'Forbidden',
          message: `El módulo "${module}" no está disponible para tu categoría de negocio "${limits.categoryName}".`,
          errorCode: 'MODULE_NOT_IN_CATEGORY',
          module,
        });
      }
    }
  }

  // ─── Resource limits ────────────────────────────────────────────────────────

  // Estado de cuenta vencido (OVERDUE) o suspendido: no puede publicar ni
  // activar nada nuevo hasta pagar (ver SellerBillingService). Va en los
  // mismos puntos que ya controlan "¿puede publicar más?": servicios y productos.
  // Público para que el menú bloquee también volver a poner a la venta un
  // producto (lo que pausa la suspensión por deuda), no solo crear.
  assertCanPublish(userId: string) {
    return this.assertNoOverdueStatement(userId);
  }

  private async assertNoOverdueStatement(userId: string) {
    const overdue = await this.prisma.sellerStatement.count({
      where: {
        sellerUserId: userId,
        status: {
          in: [SellerStatementStatus.OVERDUE, SellerStatementStatus.SUSPENDED],
        },
      },
    });
    if (overdue > 0) {
      throw new ForbiddenException(
        'Tienes un estado de cuenta vencido. Págalo en "Estado de cuenta" para volver a publicar.'
      );
    }
  }

  async assertProductLimit(userId: string, commerceId: string) {
    await this.assertNoOverdueStatement(userId);
    const limits = await this.getPlanLimits(userId);
    if (limits.maxProducts === -1) return;
    const count = await this.prisma.product.count({ where: { commerceId } });
    if (count >= limits.maxProducts) {
      throw new ForbiddenException(
        `Has alcanzado el límite de ${limits.maxProducts} productos de tu plan "${limits.planName}". Actualiza tu plan para agregar más.`
      );
    }
  }

  async assertEmployeeLimit(userId: string, commerceId: string) {
    const limits = await this.getPlanLimits(userId);
    if (limits.maxEmployees === -1) return;
    if (limits.maxEmployees === 0) {
      throw new ForbiddenException(
        `Tu plan "${limits.planName}" no incluye gestión de empleados.`
      );
    }
    const count = await this.prisma.employee.count({ where: { commerceId } });
    if (count >= limits.maxEmployees) {
      throw new ForbiddenException(
        `Has alcanzado el límite de ${limits.maxEmployees} empleados de tu plan "${limits.planName}". Actualiza tu plan para agregar más.`
      );
    }
  }

  async assertBranchLimit(userId: string, commerceId: string) {
    const limits = await this.getPlanLimits(userId);
    if (limits.maxBranches === -1) return;
    if (limits.maxBranches === 0) {
      throw new ForbiddenException(
        `Tu plan "${limits.planName}" no incluye gestión de sucursales.`
      );
    }
    const count = await this.prisma.branch.count({ where: { commerceId } });
    if (count >= limits.maxBranches) {
      throw new ForbiddenException(
        `Has alcanzado el límite de ${limits.maxBranches} sucursales de tu plan "${limits.planName}". Actualiza tu plan para agregar más.`
      );
    }
  }

  async assertOrderLimit(userId: string, commerceId: string) {
    const limits = await this.getPlanLimits(userId);
    if (limits.maxOrders === -1) return;
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const count = await this.prisma.order.count({
      where: { commerceId, createdAt: { gte: startOfMonth } },
    });
    if (count >= limits.maxOrders) {
      throw new ForbiddenException(
        `Has alcanzado el límite de ${limits.maxOrders} pedidos mensuales de tu plan "${limits.planName}". Actualiza tu plan para continuar.`
      );
    }
  }

  // Sin una cuenta de cobro activa el cliente no tiene dónde pagar (pago
  // directo) ni el proveedor dónde recibir lo liberado de una garantía.
  private async assertHasCollectionAccount(userId: string) {
    const accounts = await this.prisma.sellerPaymentAccount.count({
      where: { userId, isActive: true },
    });
    if (accounts === 0) {
      throw new ForbiddenException(
        'Agrega una cuenta de cobro (pago móvil, transferencia o Zelle) en Configuración antes de publicar servicios: es donde te pagan tus clientes.'
      );
    }
  }

  async assertServiceLimit(userId: string) {
    await this.assertNoOverdueStatement(userId);
    await this.assertHasCollectionAccount(userId);
    const limits = await this.getPlanLimits(userId);
    if (limits.maxServices === -1) return;
    const count = await this.prisma.service.count({
      where: { userId, status: ServiceStatus.ACTIVE },
    });
    if (count >= limits.maxServices) {
      throw new ForbiddenException(
        `Has alcanzado el límite de ${limits.maxServices} servicios activos de tu plan "${limits.planName}". Actualiza tu plan para agregar más.`
      );
    }
  }

  async assertJobLimit(userId: string) {
    const limits = await this.getPlanLimits(userId);
    if (limits.maxJobs === -1) return;
    const count = await this.prisma.job.count({
      where: { employerId: userId, status: JobStatus.ACTIVE },
    });
    if (count >= limits.maxJobs) {
      throw new ForbiddenException(
        `Has alcanzado el límite de ${limits.maxJobs} empleos activos de tu plan "${limits.planName}". Actualiza tu plan para publicar más.`
      );
    }
  }

  async assertServiceRequestLimit(providerId: string) {
    const limits = await this.getPlanLimits(providerId);
    if (limits.maxServiceRequests === -1) return;
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const count = await this.prisma.serviceRequest.count({
      where: { providerId, createdAt: { gte: startOfMonth } },
    });
    if (count >= limits.maxServiceRequests) {
      throw new ForbiddenException(
        `Has alcanzado el límite de ${limits.maxServiceRequests} solicitudes mensuales de tu plan "${limits.planName}". Actualiza tu plan para continuar.`
      );
    }
  }

  // ─── Usage for frontend ─────────────────────────────────────────────────────

  async getUsage(userId: string, commerceId: string) {
    const limits = await this.getPlanLimits(userId);
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [products, employees, branches, ordersThisMonth] = await Promise.all([
      this.prisma.product.count({ where: { commerceId } }),
      this.prisma.employee.count({ where: { commerceId } }),
      this.prisma.branch.count({ where: { commerceId } }),
      this.prisma.order.count({
        where: { commerceId, createdAt: { gte: startOfMonth } },
      }),
    ]);

    return {
      limits,
      usage: { products, employees, branches, ordersThisMonth },
    };
  }
}
