import { Test, TestingModule } from '@nestjs/testing';
import { PlanLimitsService } from '../../domains/money/plans/plan-limits.service';
import { PrismaService } from '../../prisma/prisma.service';
import { SYSTEM_MODULES_FACADE } from '../../domains/platform/system-modules/system-modules.facade';
import { CapabilitiesService } from '../../common/capabilities/capabilities.service';
import { ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';

describe('PlanLimitsService', () => {
  let service: PlanLimitsService;

  const mockPrismaService = {
    user: { findUnique: jest.fn() },
    subscription: { findFirst: jest.fn() },
    // Plan gratuito de la base (sin suscripción). null = no existe → FREE_LIMITS.
    plan: { findFirst: jest.fn().mockResolvedValue(null) },
    userCategory: { findUnique: jest.fn() },
    userSubcategory: { findUnique: jest.fn() },
    commerce: { findUnique: jest.fn() },
    freelancerSettings: { findUnique: jest.fn() },
    product: { count: jest.fn() },
    sellerStatement: { count: jest.fn().mockResolvedValue(0) },
    sellerPaymentAccount: { count: jest.fn().mockResolvedValue(1) },
    employee: { count: jest.fn() },
    branch: { count: jest.fn() },
    order: { count: jest.fn() },
    // AccountTypeResolver.resolve() — por defecto sin perfiles ACTIVE de
    // negocio (accountType null), los tests que necesiten FREELANCER lo
    // sobreescriben explícitamente.
    userProfile: { findMany: jest.fn().mockResolvedValue([]) },
  };

  // HAS_PROFESSIONAL_PROFILE — por defecto sin perfil PROFESSIONAL ACTIVE;
  // los tests que lo necesitan lo sobreescriben explícitamente.
  const mockCapabilities = { has: jest.fn().mockResolvedValue(false) };

  const mockSystemModulesService = {
    getDisabledModules: jest.fn().mockResolvedValue([]),
    listBusinessModules: jest
      .fn()
      .mockResolvedValue([
        'dashboard',
        'menu',
        'inventory',
        'orders',
        'customers',
        'appointments',
        'delivery',
        'expenses',
        'analytics',
        'reports',
        'sales',
        'employees',
        'branches',
        'settings',
        'notifications',
        'services',
        'service_requests',
        'jobs',
        'catalog',
        'corridas',
        'wallets',
      ]),
  };

  const userId = 'user-123';
  const commerceId = 'commerce-123';

  beforeEach(async () => {
    jest.clearAllMocks();
    mockCapabilities.has.mockResolvedValue(false);
    mockSystemModulesService.getDisabledModules.mockResolvedValue([]);
    mockSystemModulesService.listBusinessModules.mockResolvedValue([
      'dashboard',
      'menu',
      'inventory',
      'orders',
      'customers',
      'appointments',
      'delivery',
      'expenses',
      'analytics',
      'reports',
      'sales',
      'employees',
      'branches',
      'settings',
      'notifications',
      'services',
      'service_requests',
      'jobs',
      'catalog',
      'corridas',
      'wallets',
    ]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PlanLimitsService,
        { provide: CapabilitiesService, useValue: mockCapabilities },
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: SYSTEM_MODULES_FACADE, useValue: mockSystemModulesService },
      ],
    }).compile();

    service = module.get<PlanLimitsService>(PlanLimitsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getPlanLimits — role bypass', () => {
    it.each([Role.SUPERADMIN, Role.ADMIN, Role.NORMAL])(
      'grants unlimited limits to %s regardless of subscription',
      async (role) => {
        mockPrismaService.user.findUnique.mockResolvedValue({
          role,
          categoryId: null,
        });

        const limits = await service.getPlanLimits(userId);

        expect(limits.maxProducts).toBe(-1);
        expect(limits.maxEmployees).toBe(-1);
        expect(limits.planName).toBe('Sin límite');
        // Nunca debe consultar suscripción para estos roles.
        expect(mockPrismaService.subscription.findFirst).not.toHaveBeenCalled();
      }
    );

    it('respects the global kill-switch even for SUPERADMIN', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.SUPERADMIN,
        categoryId: null,
      });
      mockSystemModulesService.getDisabledModules.mockResolvedValue(['menu']);

      const limits = await service.getPlanLimits(userId);

      expect(limits.effectiveModules).not.toContain('menu');
    });
  });

  describe('getPlanLimits — COMMERCE with subscription', () => {
    it('uses the active plan limits when a subscription exists', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: null,
      });
      mockPrismaService.subscription.findFirst.mockResolvedValue({
        plan: {
          name: 'Pro',
          maxProducts: 50,
          maxEmployees: 5,
          maxBranches: 2,
          maxOrders: 500,
          maxStorage: 1000,
          enabledModules: ['dashboard', 'menu', 'orders'],
        },
      });

      const limits = await service.getPlanLimits(userId);

      expect(limits.planName).toBe('Pro');
      expect(limits.maxProducts).toBe(50);
      expect(limits.effectiveModules).toEqual(['dashboard', 'menu', 'orders']);
    });

    it('falls back to free-tier limits when there is no active subscription', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: null,
      });
      mockPrismaService.subscription.findFirst.mockResolvedValue(null);

      const limits = await service.getPlanLimits(userId);

      expect(limits.planName).toBe('Sin plan');
      expect(limits.maxProducts).toBe(10);
    });

    it('sin suscripción usa el plan gratuito de la base, no límites fijos', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: null,
      });
      mockPrismaService.subscription.findFirst.mockResolvedValue(null);
      mockPrismaService.plan.findFirst.mockResolvedValueOnce({
        name: 'Gratis',
        maxProducts: 20,
        maxEmployees: 1,
        maxBranches: 1,
        maxOrders: 50,
        maxStorage: 100,
        maxServices: 3,
        maxServiceRequests: -1,
        maxJobs: -1,
        enabledModules: ['dashboard', 'menu', 'inventory'],
      });
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        settings: null,
      });

      const limits = await service.getPlanLimits(userId);

      expect(mockPrismaService.plan.findFirst).toHaveBeenCalledWith({
        where: { status: 'ACTIVE', price: 0 },
        orderBy: { sortOrder: 'asc' },
      });
      expect(limits.planName).toBe('Gratis');
      expect(limits.maxProducts).toBe(20);
      expect(limits.maxOrders).toBe(50);
      expect(limits.effectiveModules).toEqual([
        'dashboard',
        'menu',
        'inventory',
      ]);
    });

    it('un profesional sin comercio también puede ocultar módulos (FreelancerSettings)', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: null,
        subcategoryId: null,
      });
      mockPrismaService.subscription.findFirst.mockResolvedValue({
        plan: {
          name: 'Pro',
          maxProducts: 10,
          maxEmployees: 1,
          maxBranches: 1,
          maxOrders: 10,
          maxStorage: 100,
          maxServices: 3,
          maxServiceRequests: -1,
          maxJobs: -1,
          enabledModules: ['dashboard', 'my-services', 'wallet'],
        },
      });
      mockPrismaService.commerce.findUnique.mockResolvedValue(null);
      mockPrismaService.freelancerSettings.findUnique.mockResolvedValue({
        disabledModules: ['wallet'],
      });

      const limits = await service.getPlanLimits(userId);

      expect(limits.effectiveModules).toEqual(['dashboard', 'my-services']);
    });

    it('intersects plan modules with category allowed modules', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: 'cat-1',
      });
      mockPrismaService.subscription.findFirst.mockResolvedValue({
        plan: {
          name: 'Pro',
          maxProducts: 50,
          maxEmployees: 5,
          maxBranches: 2,
          maxOrders: 500,
          maxStorage: 1000,
          enabledModules: ['dashboard', 'menu', 'orders', 'delivery'],
        },
      });
      mockPrismaService.userCategory.findUnique
        .mockResolvedValueOnce({ allowedModules: ['dashboard', 'menu'] }) // intersectWithCategory
        .mockResolvedValueOnce({ name: 'Servicios' }); // categoryName lookup
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        settings: null,
      });

      const limits = await service.getPlanLimits(userId);

      // La categoría restringe: solo dashboard/menu quedan, aunque el plan
      // incluya orders/delivery.
      expect(limits.effectiveModules).toEqual(['dashboard', 'menu']);
      expect(limits.categoryName).toBe('Servicios');
    });

    // "Tienda de Mascotas" vende producto aunque Mascotas sea un rubro de
    // servicios: la subcategoría con techo propio reemplaza al del rubro.
    it('usa el techo de la subcategoría cuando define uno propio', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: 'cat-mascotas',
        subcategoryId: 'sub-tienda',
      });
      mockPrismaService.subscription.findFirst.mockResolvedValue({
        plan: {
          name: 'Pro',
          maxProducts: 50,
          maxEmployees: 5,
          maxBranches: 2,
          maxOrders: 500,
          maxStorage: 1000,
          enabledModules: ['dashboard', 'menu', 'orders', 'services'],
        },
      });
      mockPrismaService.userCategory.findUnique
        .mockResolvedValueOnce({ allowedModules: ['dashboard', 'services'] })
        .mockResolvedValueOnce({ name: 'Mascotas' });
      mockPrismaService.userSubcategory.findUnique.mockResolvedValueOnce({
        allowedModules: ['dashboard', 'services', 'menu', 'orders'],
        categoryId: 'cat-mascotas',
      });
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        settings: null,
      });

      const limits = await service.getPlanLimits(userId);

      expect(limits.effectiveModules).toEqual([
        'dashboard',
        'menu',
        'orders',
        'services',
      ]);
    });

    it('ignora una subcategoría sin techo propio (hereda el del rubro)', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: 'cat-mascotas',
        subcategoryId: 'sub-vet',
      });
      mockPrismaService.subscription.findFirst.mockResolvedValue({
        plan: {
          name: 'Pro',
          maxProducts: 50,
          maxEmployees: 5,
          maxBranches: 2,
          maxOrders: 500,
          maxStorage: 1000,
          enabledModules: ['dashboard', 'menu', 'orders', 'services'],
        },
      });
      mockPrismaService.userCategory.findUnique
        .mockResolvedValueOnce({ allowedModules: ['dashboard', 'services'] })
        .mockResolvedValueOnce({ name: 'Mascotas' });
      mockPrismaService.userSubcategory.findUnique.mockResolvedValueOnce({
        allowedModules: [],
        categoryId: 'cat-mascotas',
      });
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        settings: null,
      });

      const limits = await service.getPlanLimits(userId);

      expect(limits.effectiveModules).toEqual(['dashboard', 'services']);
    });

    it('widens a "comercio" category (no services) with the service-provider base modules for a FREELANCER/SERVICE_PROVIDER user', async () => {
      // Caso real: comidarapida@demo.com — categoría "Comida" (techo 100%
      // comercio, sin services/jobs) pero el usuario es SERVICE_PROVIDER, sin
      // Commerce. Sin este ensanchado, su plan "Pro" (que sí incluye
      // services) nunca se lo otorgaba porque la categoría lo filtraba.
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: 'cat-comida',
      });
      mockPrismaService.subscription.findFirst.mockResolvedValue({
        plan: {
          name: 'Pro',
          maxProducts: 50,
          maxEmployees: 5,
          maxBranches: 2,
          maxOrders: 500,
          maxStorage: 1000,
          enabledModules: ['dashboard', 'menu', 'services', 'jobs'],
        },
      });
      mockPrismaService.userCategory.findUnique
        .mockResolvedValueOnce({ allowedModules: ['dashboard', 'menu'] }) // Comida: sin services/jobs
        .mockResolvedValueOnce({ name: 'Comida' });
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        settings: null,
      });
      // Un UserProfile PROFESSIONAL ACTIVE => HAS_PROFESSIONAL_PROFILE
      mockCapabilities.has.mockResolvedValue(true);

      const limits = await service.getPlanLimits(userId);

      expect(limits.effectiveModules).toEqual(
        expect.arrayContaining(['dashboard', 'menu', 'services', 'jobs'])
      );
      expect(mockCapabilities.has).toHaveBeenCalledWith(
        userId,
        'HAS_PROFESSIONAL_PROFILE'
      );
    });

    it('does NOT widen the category for a COMMERCE user in the same category (no gana módulos extra)', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: 'cat-comida',
      });
      mockPrismaService.subscription.findFirst.mockResolvedValue({
        plan: {
          name: 'Pro',
          maxProducts: 50,
          maxEmployees: 5,
          maxBranches: 2,
          maxOrders: 500,
          maxStorage: 1000,
          enabledModules: ['dashboard', 'menu', 'services', 'jobs'],
        },
      });
      mockPrismaService.userCategory.findUnique
        .mockResolvedValueOnce({ allowedModules: ['dashboard', 'menu'] })
        .mockResolvedValueOnce({ name: 'Comida' });
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        settings: null,
      });
      // Solo perfil BUSINESS ACTIVE => sin HAS_PROFESSIONAL_PROFILE (default del mock)

      const limits = await service.getPlanLimits(userId);

      expect(limits.effectiveModules).toEqual(['dashboard', 'menu']);
      expect(limits.effectiveModules).not.toContain('services');
    });

    it('does not filter by papel: effectiveModules is plan ∩ category, business-only modules are gated by permissions instead', async () => {
      // Caso real: comidarapida@demo.com (PROFESSIONAL) con el plan "Pro"
      // completo en categoría "Comida". Antes se restaban employees/branches/
      // purchases/... por accountType (MODULE_ACCOUNT_TYPE). Ahora el techo de
      // rubro/plan los incluye y es la matriz de permisos la que decide: el
      // perfil PROFESSIONAL no tiene employees:*/branches:*/... (ver
      // permission-defaults.test.ts), así que ni el sidebar ni el guard los
      // habilitan. Una sola capa por pregunta.
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: 'cat-comida',
      });
      mockPrismaService.subscription.findFirst.mockResolvedValue({
        plan: {
          name: 'Pro',
          maxProducts: 50,
          maxEmployees: 5,
          maxBranches: 2,
          maxOrders: 500,
          maxStorage: 1000,
          enabledModules: [
            'dashboard',
            'menu',
            'orders',
            'delivery',
            'customers',
            'services',
            'jobs',
            'employees',
            'branches',
            'purchases',
            'suppliers',
            'accounts',
            'inventory',
          ],
        },
      });
      mockPrismaService.userCategory.findUnique
        .mockResolvedValueOnce({
          allowedModules: [
            'dashboard',
            'menu',
            'orders',
            'delivery',
            'customers',
            'employees',
            'branches',
            'purchases',
            'suppliers',
            'accounts',
            'inventory',
          ],
        })
        .mockResolvedValueOnce({ name: 'Comida' });
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        settings: null,
      });
      mockCapabilities.has.mockResolvedValue(true);

      const limits = await service.getPlanLimits(userId);

      expect(limits.effectiveModules).toEqual(
        expect.arrayContaining([
          'dashboard',
          'menu',
          'orders',
          'delivery',
          'customers',
          'services',
          'jobs',
          'employees',
          'branches',
          'purchases',
          'suppliers',
          'accounts',
          'inventory',
        ])
      );
    });

    it('widens with service modules for a user with BOTH BUSINESS and PROFESSIONAL profiles (multi-perfil)', async () => {
      // Antes AccountTypeResolver colapsaba a 'COMMERCE' (BUSINESS gana) y
      // este usuario perdía services/jobs aunque tuviera el perfil
      // PROFESSIONAL activo. HAS_PROFESSIONAL_PROFILE se evalúa por perfil.
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: 'cat-comida',
      });
      mockPrismaService.subscription.findFirst.mockResolvedValue({
        plan: {
          name: 'Pro',
          maxProducts: 50,
          maxEmployees: 5,
          maxBranches: 2,
          maxOrders: 500,
          maxStorage: 1000,
          enabledModules: ['dashboard', 'menu', 'services', 'jobs'],
        },
      });
      mockPrismaService.userCategory.findUnique
        .mockResolvedValueOnce({ allowedModules: ['dashboard', 'menu'] })
        .mockResolvedValueOnce({ name: 'Comida' });
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        settings: null,
      });
      mockCapabilities.has.mockResolvedValue(true);

      const limits = await service.getPlanLimits(userId);

      expect(limits.effectiveModules).toEqual(
        expect.arrayContaining(['services', 'jobs'])
      );
    });

    it('does NOT grant menu/orders to a COMMERCE user in a non-product category, even if the plan includes them', async () => {
      // Caso real: tecnologia@demo.com — COMMERCE (tiene Commerce propio) en
      // categoría "Tecnología", cuyo allowedModules NO incluye menu/orders/
      // inventory (vende software, no productos físicos). El eje correcto acá
      // es la categoría, no accountType — un COMMERCE no debe ganar menu solo
      // por tener Commerce formal si su rubro no vende producto.
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: 'cat-tecnologia',
      });
      mockPrismaService.subscription.findFirst.mockResolvedValue({
        plan: {
          name: 'Pro',
          maxProducts: 50,
          maxEmployees: 5,
          maxBranches: 2,
          maxOrders: 500,
          maxStorage: 1000,
          enabledModules: [
            'dashboard',
            'menu',
            'orders',
            'services',
            'jobs',
            'appointments',
          ],
        },
      });
      mockPrismaService.userCategory.findUnique
        .mockResolvedValueOnce({
          allowedModules: ['dashboard', 'services', 'jobs', 'appointments'],
        })
        .mockResolvedValueOnce({ name: 'Tecnología' });
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        settings: null,
      });
      // Solo perfil BUSINESS ACTIVE => sin HAS_PROFESSIONAL_PROFILE (default del mock)

      const limits = await service.getPlanLimits(userId);

      expect(limits.effectiveModules).toEqual(
        expect.arrayContaining([
          'dashboard',
          'services',
          'jobs',
          'appointments',
        ])
      );
      expect(limits.effectiveModules).not.toContain('menu');
      expect(limits.effectiveModules).not.toContain('orders');
    });
  });

  describe('getLockedModules', () => {
    const planWith = (modules: string[]) =>
      mockPrismaService.subscription.findFirst.mockResolvedValue({
        plan: {
          name: 'Pro',
          maxProducts: 50,
          maxEmployees: 5,
          maxBranches: 2,
          maxOrders: 500,
          maxStorage: 1000,
          enabledModules: modules,
        },
      });

    it('distingue lo que no trae el plan de lo que no permite el rubro', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: 'cat-1',
        subcategoryId: null,
      });
      // El plan trae services pero no jobs; el rubro solo permite dashboard y menu.
      planWith(['dashboard', 'menu', 'services']);
      mockPrismaService.userCategory.findUnique.mockResolvedValue({
        allowedModules: ['dashboard', 'menu'],
      });
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        settings: null,
      });

      const locked = await service.getLockedModules(userId);

      expect(locked).toContainEqual({ module: 'services', reason: 'RUBRO' });
      expect(locked).toContainEqual({ module: 'jobs', reason: 'PLAN' });
      expect(locked.map((l) => l.module)).not.toContain('dashboard');
      expect(locked.map((l) => l.module)).not.toContain('menu');
    });

    it('un módulo que el usuario solo ocultó él mismo no cuenta como bloqueado', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: null,
        subcategoryId: null,
      });
      planWith(['dashboard', 'services']);
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        settings: { disabledModules: ['services'] },
      });
      const locked = await service.getLockedModules(userId);
      expect(locked.map((l) => l.module)).not.toContain('services');
    });

    it('no lista los módulos apagados para todos (no se pueden pedir)', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: null,
        subcategoryId: null,
      });
      planWith(['dashboard']);
      mockSystemModulesService.getDisabledModules.mockResolvedValue([
        'wallets',
      ]);
      mockPrismaService.commerce.findUnique.mockResolvedValue({
        settings: null,
      });
      const locked = await service.getLockedModules(userId);
      expect(locked.map((l) => l.module)).not.toContain('wallets');
    });

    it.each([Role.SUPERADMIN, Role.ADMIN, Role.NORMAL])(
      '%s lo tiene todo: nada bloqueado',
      async (role) => {
        mockPrismaService.user.findUnique.mockResolvedValue({ role });
        await expect(service.getLockedModules(userId)).resolves.toEqual([]);
      }
    );
  });

  describe('estado de cuenta vencido', () => {
    it('bloquea crear productos y activar servicios hasta pagar', async () => {
      mockPrismaService.sellerStatement.count.mockResolvedValueOnce(1);
      await expect(service.assertProductLimit('u1', 'c1')).rejects.toThrow(
        'estado de cuenta vencido'
      );
      mockPrismaService.sellerStatement.count.mockResolvedValueOnce(1);
      await expect(service.assertServiceLimit('u1')).rejects.toThrow(
        'estado de cuenta vencido'
      );
      expect(mockPrismaService.product.count).not.toHaveBeenCalled();
    });
  });

  describe('cuenta de cobro', () => {
    it('no deja publicar ni reactivar servicios sin una cuenta de cobro activa', async () => {
      mockPrismaService.sellerPaymentAccount.count.mockResolvedValueOnce(0);
      await expect(service.assertServiceLimit('u1')).rejects.toThrow(
        'Agrega una cuenta de cobro'
      );
      expect(mockPrismaService.sellerPaymentAccount.count).toHaveBeenCalledWith(
        { where: { userId: 'u1', isActive: true } }
      );
    });

    it('los productos (inventario del comercio) no la exigen', async () => {
      mockPrismaService.sellerPaymentAccount.count.mockResolvedValue(0);
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.NORMAL,
        categoryId: null,
      });
      await expect(
        service.assertProductLimit('u1', 'c1')
      ).resolves.toBeUndefined();
      mockPrismaService.sellerPaymentAccount.count.mockResolvedValue(1);
    });
  });

  describe('assertProductLimit', () => {
    it('does not throw when the plan is unlimited', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.NORMAL,
        categoryId: null,
      });

      await expect(
        service.assertProductLimit(userId, commerceId)
      ).resolves.toBeUndefined();
      expect(mockPrismaService.product.count).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException once the product count reaches the plan limit', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: null,
      });
      mockPrismaService.subscription.findFirst.mockResolvedValue(null); // free tier: maxProducts 10
      mockPrismaService.product.count.mockResolvedValue(10);

      await expect(
        service.assertProductLimit(userId, commerceId)
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows creating a product when under the limit', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: null,
      });
      mockPrismaService.subscription.findFirst.mockResolvedValue(null);
      mockPrismaService.product.count.mockResolvedValue(9);

      await expect(
        service.assertProductLimit(userId, commerceId)
      ).resolves.toBeUndefined();
    });
  });

  describe('assertEmployeeLimit', () => {
    it('throws when the plan does not include employee management (limit 0)', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: null,
      });
      mockPrismaService.subscription.findFirst.mockResolvedValue({
        plan: {
          name: 'Starter',
          maxProducts: 10,
          maxEmployees: 0,
          maxBranches: 0,
          maxOrders: 30,
          maxStorage: 0,
          enabledModules: ['dashboard'],
        },
      });

      await expect(
        service.assertEmployeeLimit(userId, commerceId)
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrismaService.employee.count).not.toHaveBeenCalled();
    });
  });

  describe('assertOrderLimit', () => {
    it('only counts orders created since the start of the current month', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: null,
      });
      mockPrismaService.subscription.findFirst.mockResolvedValue(null); // free tier: maxOrders 30
      mockPrismaService.order.count.mockResolvedValue(29);

      await service.assertOrderLimit(userId, commerceId);

      const callArgs = mockPrismaService.order.count.mock.calls[0][0];
      expect(callArgs.where.commerceId).toBe(commerceId);
      expect(callArgs.where.createdAt.gte.getDate()).toBe(1);
    });

    it('throws ForbiddenException once the monthly order limit is reached', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        role: Role.PROFESIONAL,
        categoryId: null,
      });
      mockPrismaService.subscription.findFirst.mockResolvedValue(null);
      mockPrismaService.order.count.mockResolvedValue(30);

      await expect(
        service.assertOrderLimit(userId, commerceId)
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('assertModuleAccess: errores con código', () => {
    const limits = (over: Record<string, unknown>) => ({
      planName: 'Pro',
      categoryName: 'Diseño',
      enabledModules: ['orders', 'sales'],
      effectiveModules: ['sales'],
      ...over,
    });

    it('módulo del plan pero no de la categoría -> MODULE_NOT_IN_CATEGORY', async () => {
      jest.spyOn(service, 'getPlanLimits').mockResolvedValue(limits({}) as any);
      const err: any = await service
        .assertModuleAccess('u1', 'orders')
        .catch((e) => e);
      expect(err).toBeInstanceOf(ForbiddenException);
      expect(err.getResponse()).toEqual(
        expect.objectContaining({
          errorCode: 'MODULE_NOT_IN_CATEGORY',
          module: 'orders',
        })
      );
      expect(err.message).toContain('no está disponible para tu categoría');
    });

    it('módulo fuera del plan -> MODULE_NOT_IN_PLAN', async () => {
      jest
        .spyOn(service, 'getPlanLimits')
        .mockResolvedValue(limits({ enabledModules: ['sales'] }) as any);
      const err: any = await service
        .assertModuleAccess('u1', 'orders')
        .catch((e) => e);
      expect(err.getResponse()).toEqual(
        expect.objectContaining({
          errorCode: 'MODULE_NOT_IN_PLAN',
          module: 'orders',
        })
      );
      expect(err.message).toContain('no está incluido en tu plan');
    });

    it('módulo disponible: no lanza', async () => {
      jest
        .spyOn(service, 'getPlanLimits')
        .mockResolvedValue(limits({ effectiveModules: ['orders'] }) as any);
      await expect(
        service.assertModuleAccess('u1', 'orders')
      ).resolves.toBeUndefined();
    });
  });
});
