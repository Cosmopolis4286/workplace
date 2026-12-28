import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import { NAVIGATION_TREE } from '../../domains/platform/navigation/navigation-tree.data';
import { NavigationService } from '../../domains/platform/navigation/navigation.service';
import { PERMISSIONS_FACADE } from '../../domains/identity-access/permissions/permissions.facade';
import { PLAN_LIMITS_FACADE } from '../../domains/money/plans/plan-limits.facade';
import {
  CapabilitiesService,
  CapabilityMap,
} from '../../common/capabilities/capabilities.service';

describe('NavigationService', () => {
  let service: NavigationService;
  let permissionsService: {
    getRolePermissions: jest.Mock;
    getUserOverrides: jest.Mock;
    getActiveProfilePermissions: jest.Mock;
  };
  let planLimitsService: { getPlanLimits: jest.Mock };
  // Cada test fija las capacidades reales del usuario (¿tiene Commerce?
  // ¿qué perfiles ACTIVE?), independiente de `role`. El papel lo deciden los
  // permisos mockeados; esto solo decide los prerrequisitos.
  const NONE: CapabilityMap = {
    HAS_COMMERCE: false,
    HAS_PROFESSIONAL_PROFILE: false,
    HAS_BUSINESS_PROFILE: false,
    IS_PROMOTER: false,
    IS_DRIVER: false,
  };
  const BUSINESS_WITH_COMMERCE: CapabilityMap = {
    HAS_COMMERCE: true,
    HAS_PROFESSIONAL_PROFILE: false,
    HAS_BUSINESS_PROFILE: true,
    IS_PROMOTER: false,
    IS_DRIVER: false,
  };
  const PROFESSIONAL_WITHOUT_COMMERCE: CapabilityMap = {
    HAS_COMMERCE: false,
    HAS_PROFESSIONAL_PROFILE: true,
    HAS_BUSINESS_PROFILE: false,
    IS_PROMOTER: false,
    IS_DRIVER: false,
  };
  const PROFESSIONAL_WITH_COMMERCE: CapabilityMap = {
    HAS_COMMERCE: true,
    HAS_PROFESSIONAL_PROFILE: true,
    HAS_BUSINESS_PROFILE: false,
    IS_PROMOTER: false,
    IS_DRIVER: false,
  };
  let currentCapabilities: CapabilityMap;

  beforeEach(async () => {
    permissionsService = {
      getRolePermissions: jest.fn().mockResolvedValue([]),
      getUserOverrides: jest.fn().mockResolvedValue({}),
      getActiveProfilePermissions: jest.fn().mockResolvedValue([]),
    };
    planLimitsService = {
      getPlanLimits: jest.fn().mockResolvedValue({
        effectiveModules: [],
        categoryName: null,
      }),
    };
    currentCapabilities = NONE;
    const capabilitiesService = {
      resolve: jest.fn().mockImplementation(async () => currentCapabilities),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NavigationService,
        { provide: PERMISSIONS_FACADE, useValue: permissionsService },
        { provide: PLAN_LIMITS_FACADE, useValue: planLimitsService },
        { provide: CapabilitiesService, useValue: capabilitiesService },
      ],
    }).compile();

    service = module.get<NavigationService>(NavigationService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('muestra Mi tienda a Commerce, Professional e híbridos, pero no a clientes sin perfiles de negocio', async () => {
    const hasMyStore = async (capabilities: CapabilityMap) => {
      currentCapabilities = capabilities;
      const result = await service.buildNavigationForUser({
        id: 'u1',
        role: Role.PROFESIONAL,
      });
      return result.sections
        .find((section) => section.id === 'business')
        ?.items.some((item) => item.id === 'my-store');
    };

    expect(await hasMyStore(BUSINESS_WITH_COMMERCE)).toBe(true);
    expect(await hasMyStore(PROFESSIONAL_WITHOUT_COMMERCE)).toBe(true);
    expect(await hasMyStore(PROFESSIONAL_WITH_COMMERCE)).toBe(true);
    expect(await hasMyStore(NONE)).toBe(false);
  });

  it('Ventas exige el módulo orders y un Commerce: un prestador de servicios o un superadmin no la ven', async () => {
    const hasSales = async (
      role: Role,
      capabilities: CapabilityMap,
      modules: string[]
    ) => {
      currentCapabilities = capabilities;
      permissionsService.getRolePermissions.mockResolvedValue([
        'sales:view',
        'orders:view',
      ]);
      planLimitsService.getPlanLimits.mockResolvedValue({
        effectiveModules: modules,
        categoryName: null,
      });
      const result = await service.buildNavigationForUser({ id: 'u1', role });
      return Boolean(
        result.sections
          .find((section) => section.id === 'sales')
          ?.items.some((item) => item.id === 'sales')
      );
    };

    // Comercio con pedidos: sí.
    expect(
      await hasSales(Role.PROFESIONAL, BUSINESS_WITH_COMMERCE, [
        'sales',
        'orders',
      ])
    ).toBe(true);
    // Prestador de servicios (rubro con "sales" pero sin "orders"): no.
    expect(
      await hasSales(Role.PROFESIONAL, PROFESSIONAL_WITHOUT_COMMERCE, ['sales'])
    ).toBe(false);
    // Aunque la categoría traiga "orders", sin Commerce toda la API da 403.
    expect(
      await hasSales(Role.PROFESIONAL, PROFESSIONAL_WITHOUT_COMMERCE, [
        'sales',
        'orders',
      ])
    ).toBe(false);
    // Superadmin: ve Ventas solo si tuviera Commerce (no lo tiene).
    expect(await hasSales(Role.SUPERADMIN, NONE, ['sales', 'orders'])).toBe(
      false
    );
    // La ruta lo exige también para el middleware del frontend.
    const maps = service.getRouteMaps();
    expect(maps.routeAnyModules['/sales']).toEqual(['orders']);
    expect(maps.routeCapabilities['/sales']).toBe('HAS_COMMERCE');
  });

  it('Configuración la ve toda cuenta (aun sin permisos ni perfiles) y su ruta no exige permiso', async () => {
    for (const role of [Role.NORMAL, Role.PROFESIONAL, Role.ADMIN]) {
      const result = await service.buildNavigationForUser({ id: 'u1', role });
      const mine = result.sections.find((s) => s.id === 'my-account');
      expect(mine?.items.map((i) => i.id)).toContain('settings');
    }
    // Sin esto el middleware del frontend devolvería al dashboard a un cliente
    // que entra a /settings (pasaba cuando exigía 'settings:view').
    expect(service.getRouteMaps().routePermissions['/settings']).toBeNull();
  });

  it('excludes sections with no visible items for a restricted role', async () => {
    // NORMAL sin permisos de rol ni overrides: la mayoría de secciones
    // (empresa, ventas, operaciones) deberían quedar vacías y no aparecer.
    const result = await service.buildNavigationForUser({
      id: 'u1',
      role: Role.NORMAL,
    });

    const sectionIds = result.sections.map((s) => s.id);
    expect(sectionIds).not.toContain('company');
    expect(sectionIds).not.toContain('administration-people');
    expect(sectionIds).not.toContain('administration-catalog');
    expect(sectionIds).not.toContain('administration-money');
    expect(sectionIds).not.toContain('administration-system');
    // "my-account" siempre tiene items sin condición de permiso -> siempre visible
    expect(sectionIds).toContain('my-account');
  });

  it('hides menu:view when the category (allowedModules) does not grant the "menu" module', async () => {
    // Gating es 100% por effectiveModules (plan ∩ categoría.allowedModules,
    // ver PlanLimitsService) — ya no por un nombre de categoría hardcodeado.
    // Cualquier categoría cuyo admin no le agregó "menu" a allowedModules
    // queda afuera, sin importar su nombre.
    permissionsService.getRolePermissions.mockResolvedValue(['menu:view']);
    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: ['services'],
      categoryName: 'Servicios',
    });

    currentCapabilities = BUSINESS_WITH_COMMERCE;
    const result = await service.buildNavigationForUser({
      id: 'u1',
      role: Role.PROFESIONAL,
    });

    const catalogSection = result.sections.find((s) => s.id === 'catalog');
    expect(catalogSection?.items.find((i) => i.id === 'menu')).toBeUndefined();
  });

  it('shows menu:view for any category whose allowedModules grants "menu"', async () => {
    permissionsService.getRolePermissions.mockResolvedValue(['menu:view']);
    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: ['menu'],
      categoryName: 'Comida',
    });

    currentCapabilities = BUSINESS_WITH_COMMERCE;
    const result = await service.buildNavigationForUser({
      id: 'u1',
      role: Role.PROFESIONAL,
    });

    const catalogSection = result.sections.find((s) => s.id === 'catalog');
    expect(catalogSection?.items.find((i) => i.id === 'menu')).toBeDefined();
  });

  // No existe un módulo 'cash' en planes ni rubros: con requiresModule la
  // Caja no le aparecía a ningún comercio. Ahora va con el POS (pedidos).
  it('muestra la Caja a un comercio con el módulo de pedidos y la oculta sin él', async () => {
    permissionsService.getRolePermissions.mockResolvedValue([
      'cash:view',
      'orders:view',
    ]);
    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: ['orders'],
      categoryName: 'Comida',
    });
    currentCapabilities = BUSINESS_WITH_COMMERCE;

    const cashItem = async () =>
      (
        await service.buildNavigationForUser({
          id: 'u1',
          role: Role.PROFESIONAL,
        })
      ).sections
        .flatMap((s) => s.items)
        .find((i) => i.id === 'cash-register');

    expect(await cashItem()).toBeDefined();

    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: [],
      categoryName: 'Comida',
    });
    expect(await cashItem()).toBeUndefined();
  });

  it('llama "Menú" al ítem en el rubro Comida y "Productos" en los demás', async () => {
    permissionsService.getRolePermissions.mockResolvedValue(['menu:view']);
    currentCapabilities = BUSINESS_WITH_COMMERCE;
    const menuLabel = async (categoryName: string | null) => {
      planLimitsService.getPlanLimits.mockResolvedValue({
        effectiveModules: ['menu'],
        categoryName,
      });
      const result = await service.buildNavigationForUser({
        id: 'u1',
        role: Role.PROFESIONAL,
      });
      return result.sections
        .flatMap((s) => s.items)
        .find((i) => i.id === 'menu')?.label;
    };

    expect(await menuLabel('Comida')).toBe('Menú');
    expect(await menuLabel('Comercio')).toBe('Productos');
    expect(await menuLabel(null)).toBe('Productos');
  });

  it('muestra "Transporte y Fletes" a un comercio aunque su rubro no traiga el módulo corridas', async () => {
    permissionsService.getRolePermissions.mockResolvedValue(['corridas:view']);
    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: ['menu', 'orders'],
      categoryName: 'Comida',
    });
    currentCapabilities = BUSINESS_WITH_COMMERCE;

    const result = await service.buildNavigationForUser({
      id: 'u1',
      role: Role.PROFESIONAL,
    });

    expect(
      result.sections.flatMap((s) => s.items).find((i) => i.id === 'rides')
    ).toBeDefined();
  });

  it('hides /jobs for a NORMAL user even though jobs:view is granted at the role level', async () => {
    // Role.NORMAL tiene jobs:view/jobs:create en su matriz de permisos por
    // diseño (ver seed.js — alta directa), pero /jobs es "gestiona las
    // vacantes que publicas": sin este gating, un NORMAL sin ningún
    // UserProfile de negocio veía el ítem "Empleos" en la sección "Empresa"
    // sin tener nada que publicar (bug reportado en el sidebar real).
    permissionsService.getRolePermissions.mockResolvedValue(['jobs:view']);
    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: ['jobs'],
      categoryName: null,
    });

    const result = await service.buildNavigationForUser({
      id: 'u1',
      role: Role.NORMAL,
    });

    const companySection = result.sections.find((s) => s.id === 'company');
    expect(companySection).toBeUndefined();
  });

  it('hides /jobs for a FREELANCER without the employees module (solo individual, sin equipo)', async () => {
    // Caso real reportado: un FREELANCER individual (ej. repartidor) veía
    // "Empleos" en la sección "Empresa" aunque no gestiona personal — el
    // primer fix solo distinguía NORMAL de PROFESIONAL vía accountTypeOnly,
    // sin mirar si el plan realmente incluye el módulo 'employees'.
    permissionsService.getRolePermissions.mockResolvedValue(['jobs:view']);
    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: ['jobs', 'corridas', 'delivery'], // sin 'employees'
      categoryName: null,
    });

    currentCapabilities = PROFESSIONAL_WITHOUT_COMMERCE;
    const result = await service.buildNavigationForUser({
      id: 'u1',
      role: Role.PROFESIONAL,
    });

    const companySection = result.sections.find((s) => s.id === 'company');
    expect(companySection?.items.find((i) => i.id === 'jobs')).toBeUndefined();
  });

  it('shows /jobs for a PROFESIONAL user whose plan includes the employees module', async () => {
    permissionsService.getRolePermissions.mockResolvedValue([
      'jobs:view',
      'employees:view',
    ]);
    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: ['jobs', 'employees'],
      categoryName: null,
    });

    currentCapabilities = BUSINESS_WITH_COMMERCE;
    const result = await service.buildNavigationForUser({
      id: 'u1',
      role: Role.PROFESIONAL,
    });

    const companySection = result.sections.find((s) => s.id === 'company');
    expect(companySection?.items.find((i) => i.id === 'jobs')).toBeDefined();
  });

  it('un cliente sin perfil no ve Oportunidades ni Presupuestos; quien ofrece sí', async () => {
    permissionsService.getRolePermissions.mockResolvedValue([
      'opportunities:view',
    ]);
    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: [],
      categoryName: null,
    });
    const ids = async (role: Role, caps: CapabilityMap) => {
      currentCapabilities = caps;
      const r = await service.buildNavigationForUser({ id: 'u1', role });
      return r.sections.flatMap((sec) => sec.items.map((i) => i.id));
    };

    const cliente = await ids(Role.NORMAL, NONE);
    expect(cliente).not.toContain('opportunities');
    expect(cliente).not.toContain('quotes');

    const independiente = await ids(
      Role.PROFESIONAL,
      PROFESSIONAL_WITHOUT_COMMERCE
    );
    expect(independiente).toContain('opportunities');
    expect(independiente).toContain('quotes');

    const comercio = await ids(Role.PROFESIONAL, BUSINESS_WITH_COMMERCE);
    expect(comercio).toContain('quotes');
  });

  it('el acceso directo por URL también exige un perfil: /jobs, /opportunities y /presupuestos', () => {
    // El middleware de módulos del frontend deja pasar a NORMAL, así que el
    // bloqueo de la ruta tiene que venir de las capacidades.
    const { routeAnyCapabilities } = service.getRouteMaps();
    for (const route of ['/jobs', '/opportunities', '/presupuestos']) {
      expect(routeAnyCapabilities[route]).toEqual(
        expect.arrayContaining(['HAS_COMMERCE', 'HAS_PROFESSIONAL_PROFILE'])
      );
    }
  });

  it('excludes NORMAL from /orders but includes /my-orders (rolesOnly)', async () => {
    permissionsService.getRolePermissions.mockResolvedValue(['orders:view']);
    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: ['orders'],
      categoryName: null,
    });

    const result = await service.buildNavigationForUser({
      id: 'u1',
      role: Role.NORMAL,
    });

    const activitySection = result.sections.find((s) => s.id === 'activity');
    const operationsSection = result.sections.find(
      (s) => s.id === 'operations'
    );
    expect(
      activitySection?.items.find((i) => i.id === 'my-orders')
    ).toBeDefined();
    expect(
      operationsSection?.items.find((i) => i.id === 'orders')
    ).toBeUndefined();
  });

  it('excludes a PROFESSIONAL without Commerce from /orders, /employees but includes /modules, /my-plan (capabilities)', async () => {
    permissionsService.getRolePermissions.mockResolvedValue([
      'orders:view',
      'employees:view',
    ]);
    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: ['orders', 'employees'],
      categoryName: null,
    });

    currentCapabilities = PROFESSIONAL_WITHOUT_COMMERCE;
    const result = await service.buildNavigationForUser({
      id: 'u1',
      role: Role.PROFESIONAL,
    });

    const operationsSection = result.sections.find(
      (s) => s.id === 'operations'
    );
    const companySection = result.sections.find((s) => s.id === 'company');
    const businessSection = result.sections.find((s) => s.id === 'business');
    expect(
      operationsSection?.items.find((i) => i.id === 'orders')
    ).toBeUndefined();
    expect(companySection).toBeUndefined();
    expect(
      businessSection?.items.find((i) => i.id === 'modules')
    ).toBeDefined();
    expect(
      businessSection?.items.find((i) => i.id === 'my-plan')
    ).toBeDefined();
    expect(
      businessSection?.items.find((i) => i.id === 'pricing')
    ).toBeUndefined();
  });

  it('shows /orders, /employees for COMMERCE and excludes /pricing (capabilities)', async () => {
    permissionsService.getRolePermissions.mockResolvedValue([
      'orders:view',
      'employees:view',
    ]);
    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: ['orders', 'employees'],
      categoryName: null,
    });

    currentCapabilities = BUSINESS_WITH_COMMERCE;
    const result = await service.buildNavigationForUser({
      id: 'u1',
      role: Role.PROFESIONAL,
    });

    const operationsSection = result.sections.find(
      (s) => s.id === 'operations'
    );
    const companySection = result.sections.find((s) => s.id === 'company');
    const businessSection = result.sections.find((s) => s.id === 'business');
    expect(
      operationsSection?.items.find((i) => i.id === 'orders')
    ).toBeDefined();
    expect(
      companySection?.items.find((i) => i.id === 'employees')
    ).toBeDefined();
    expect(
      businessSection?.items.find((i) => i.id === 'pricing')
    ).toBeUndefined();
  });

  it('PROFESSIONAL selling product (opción 2): sees /orders and /menu via Commerce, but not /employees (permission is BUSINESS-only)', async () => {
    // comidarapida@demo.com: perfil PROFESSIONAL con Commerce en "Comida".
    // El módulo employees está en su effectiveModules (la categoría lo trae),
    // pero el perfil PROFESSIONAL no concede employees:view — una sola capa
    // decide cada cosa, sin listas de accountType.
    permissionsService.getRolePermissions.mockResolvedValue([
      'orders:view',
      'menu:view',
    ]);
    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: ['orders', 'menu', 'employees'],
      categoryName: 'Comida',
    });

    currentCapabilities = PROFESSIONAL_WITH_COMMERCE;
    const result = await service.buildNavigationForUser({
      id: 'u1',
      role: Role.PROFESIONAL,
    });

    const operationsSection = result.sections.find(
      (s) => s.id === 'operations'
    );
    const catalogSection = result.sections.find((s) => s.id === 'catalog');
    expect(
      operationsSection?.items.find((i) => i.id === 'orders')
    ).toBeDefined();
    expect(catalogSection?.items.find((i) => i.id === 'menu')).toBeDefined();
    expect(result.sections.find((s) => s.id === 'company')).toBeUndefined();
  });

  it('hides /jobs when the employees module comes from the category but the profile lacks employees:view', async () => {
    // comidarapida@demo.com: "Comida" trae 'employees' en allowedModules,
    // pero el perfil PROFESSIONAL no concede employees:view (exclusivo de
    // BUSINESS). /jobs usa 'employees' como señal de "gestiona personal".
    permissionsService.getRolePermissions.mockResolvedValue(['jobs:view']);
    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: ['jobs', 'employees'],
      categoryName: 'Comida',
    });

    currentCapabilities = PROFESSIONAL_WITH_COMMERCE;
    const result = await service.buildNavigationForUser({
      id: 'u1',
      role: Role.PROFESIONAL,
    });

    expect(result.sections.find((s) => s.id === 'company')).toBeUndefined();
  });

  it('hides commerce-bound items when the user has permission and module but NO Commerce', async () => {
    // Diseñador: su categoría trae customers/expenses y su perfil tiene el
    // permiso (kit de venta de producto), pero sin Commerce no hay sobre qué
    // operar — el mismo 403 que daría ModuleAccessGuard.
    permissionsService.getRolePermissions.mockResolvedValue(['customers:view']);
    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: ['customers'],
      categoryName: 'Diseño',
    });

    currentCapabilities = PROFESSIONAL_WITHOUT_COMMERCE;
    const result = await service.buildNavigationForUser({
      id: 'u1',
      role: Role.PROFESIONAL,
    });

    const operationsSection = result.sections.find(
      (s) => s.id === 'operations'
    );
    expect(
      operationsSection?.items.find((i) => i.id === 'customers')
    ).toBeUndefined();
  });

  it('a user override grants a permission the role does not have', async () => {
    permissionsService.getRolePermissions.mockResolvedValue([]);
    permissionsService.getUserOverrides.mockResolvedValue({
      'users:view': true,
    });

    const result = await service.buildNavigationForUser({
      id: 'u1',
      role: Role.ADMIN,
    });

    const adminSection = result.sections.find(
      (s) => s.id === 'administration-people'
    );
    expect(
      adminSection?.items.find((i) => i.id === 'admin-users')
    ).toBeDefined();
  });

  it('shows Permisos to ADMIN and keeps it hidden from PROFESIONAL and NORMAL', async () => {
    permissionsService.getRolePermissions.mockImplementation(async (role) =>
      role === Role.ADMIN ? ['permissions:manage'] : []
    );

    const adminResult = await service.buildNavigationForUser({
      id: 'admin-1',
      role: Role.ADMIN,
    });
    const adminSystem = adminResult.sections.find(
      (section) => section.id === 'administration-system'
    );
    expect(
      adminSystem?.items.find((item) => item.id === 'admin-permissions')
    ).toBeDefined();

    for (const role of [Role.PROFESIONAL, Role.NORMAL]) {
      const result = await service.buildNavigationForUser({
        id: `user-${role}`,
        role,
      });
      expect(
        result.sections
          .flatMap((section) => section.items)
          .find((item) => item.id === 'admin-permissions')
      ).toBeUndefined();
    }
  });

  it('SUPERADMIN sees every permission-gated item regardless of role permissions', async () => {
    const result = await service.buildNavigationForUser({
      id: 'u1',
      role: Role.SUPERADMIN,
    });

    const adminSections = result.sections.filter((s) =>
      s.id.startsWith('administration-')
    );
    const totalAdminItems = adminSections.reduce(
      (sum, s) => sum + s.items.length,
      0
    );
    expect(totalAdminItems).toBeGreaterThan(0);
  });

  it('grants a permission via an active UserProfile even when the role does not include it', async () => {
    // Caso central del fix: Role.PROFESIONAL es la unión COMMERCE∪FREELANCER
    // a nivel de rol, pero el ítem debe reflejar el/los UserProfile ACTIVE
    // reales del usuario, igual que hasEffectivePermission ya hace para
    // autorizar el endpoint. Sin este fix, un permiso ausente del rol pero
    // concedido solo vía ProfilePermission nunca aparecería en el sidebar.
    permissionsService.getRolePermissions.mockResolvedValue([]);
    // Ventas opera sobre pedidos: pide también orders:view y el módulo orders.
    permissionsService.getActiveProfilePermissions.mockResolvedValue([
      'sales:view',
      'orders:view',
    ]);
    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: ['sales', 'orders'],
      categoryName: null,
    });

    currentCapabilities = BUSINESS_WITH_COMMERCE;
    const result = await service.buildNavigationForUser({
      id: 'u1',
      role: Role.PROFESIONAL,
    });

    const salesSection = result.sections.find((s) => s.id === 'sales');
    expect(salesSection?.items.find((i) => i.id === 'sales')).toBeDefined();
  });

  it('keeps only Dashboard/Asistente IA in the flat "top" section, grouping the rest into catalog/activity', async () => {
    permissionsService.getRolePermissions.mockResolvedValue([
      'dashboard:view',
      'menu:view',
      'inventory:view',
      'services:view',
      'service_requests:view',
      'opportunities:view',
      'corridas:view',
      'wallets:use',
    ]);
    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: [
        'menu',
        'inventory',
        'services',
        'service_requests',
        'corridas',
        'wallets',
      ],
      categoryName: null,
    });

    currentCapabilities = BUSINESS_WITH_COMMERCE;
    const result = await service.buildNavigationForUser({
      id: 'u1',
      role: Role.PROFESIONAL,
    });

    const topSection = result.sections.find((s) => s.id === 'top');
    const catalogSection = result.sections.find((s) => s.id === 'catalog');
    const activitySection = result.sections.find((s) => s.id === 'activity');

    expect(topSection?.items.map((i) => i.id).sort()).toEqual([
      'ai-assistant',
      'dashboard',
    ]);
    expect(catalogSection?.items.find((i) => i.id === 'menu')).toBeDefined();
    expect(
      catalogSection?.items.find((i) => i.id === 'inventory')
    ).toBeDefined();
    expect(
      catalogSection?.items.find((i) => i.id === 'my-services')
    ).toBeDefined();
    expect(
      activitySection?.items.find((i) => i.id === 'service-requests')
    ).toBeDefined();
    expect(
      activitySection?.items.find((i) => i.id === 'opportunities')
    ).toBeDefined();
    expect(activitySection?.items.find((i) => i.id === 'rides')).toBeDefined();
    // Sin Pago Protegido no hay billetera (la plataforma no custodia fondos).
    expect(
      activitySection?.items.find((i) => i.id === 'wallet')
    ).toBeUndefined();
  });

  it('shows the wallet only when PROTECTED_PAYMENTS_ENABLED is on', async () => {
    permissionsService.getRolePermissions.mockResolvedValue(['wallets:use']);
    planLimitsService.getPlanLimits.mockResolvedValue({
      effectiveModules: ['wallets'],
      categoryName: null,
    });
    currentCapabilities = BUSINESS_WITH_COMMERCE;
    const ids = async () =>
      (
        await service.buildNavigationForUser({
          id: 'u1',
          role: Role.PROFESIONAL,
        })
      ).sections.flatMap((s) => s.items.map((i) => i.id));

    const previous = process.env.PROTECTED_PAYMENTS_ENABLED;
    try {
      delete process.env.PROTECTED_PAYMENTS_ENABLED;
      expect(await ids()).not.toContain('wallet');
      process.env.PROTECTED_PAYMENTS_ENABLED = 'true';
      expect(await ids()).toContain('wallet');
    } finally {
      if (previous === undefined) delete process.env.PROTECTED_PAYMENTS_ENABLED;
      else process.env.PROTECTED_PAYMENTS_ENABLED = previous;
    }
  });

  describe('getRouteMaps', () => {
    it('expone requiresAnyModule por ruta para el middleware y el acceso rápido', () => {
      const { routeAnyModules } = service.getRouteMaps();
      expect(routeAnyModules['/jobs']).toEqual(['employees']);
      expect(routeAnyModules['/orders']).toBeUndefined();
    });

    it('expone requiresAnyCapability por ruta para proteger accesos directos', () => {
      const { routeAnyCapabilities } = service.getRouteMaps();
      expect(routeAnyCapabilities['/my-store']).toEqual([
        'HAS_COMMERCE',
        'HAS_PROFESSIONAL_PROFILE',
      ]);
      expect(routeAnyCapabilities['/payments/incoming']).toEqual([
        'HAS_COMMERCE',
        'HAS_PROFESSIONAL_PROFILE',
      ]);
    });

    it('is static and does not depend on the user', () => {
      const first = service.getRouteMaps();
      const second = service.getRouteMaps();

      expect(first).toEqual(second);
      expect(first.routePermissions['/dashboard']).toBe('dashboard:view');
      expect(first.routeModules['/orders']).toBe('orders');
    });

    it('exposes routeCapabilities so the frontend middleware stops hardcoding COMMERCE_ONLY_ROUTES', () => {
      const { routeCapabilities } = service.getRouteMaps();

      for (const route of [
        '/orders',
        '/customers',
        '/menu',
        '/expenses',
        '/employees',
        '/cash-register',
      ]) {
        expect(routeCapabilities[route]).toBe('HAS_COMMERCE');
      }
      expect(routeCapabilities['/my-services']).toBeUndefined();
    });
  });

  describe('Comunidad y administración', () => {
    const idsOf = (res: any, sectionId: string): string[] =>
      res.sections
        .find((s: any) => s.id === sectionId)
        ?.items.map((i: any) => i.id) ?? [];

    it('Comunidad: Nexo y "Se busca" los ve quien compra, "Invitar" toda cuenta; el admin solo ve Invitar', async () => {
      for (const role of [Role.NORMAL, Role.PROFESIONAL]) {
        const res = await service.buildNavigationForUser({ id: 'u1', role });
        expect(idsOf(res, 'community')).toEqual([
          'nexo',
          'wanted',
          'invite',
          'directory',
        ]);
      }
      const admin = await service.buildNavigationForUser({
        id: 'a1',
        role: Role.ADMIN,
      });
      expect(idsOf(admin, 'community')).toEqual(['invite', 'directory']);
    });

    it('Comunidad va entre Mi Actividad y Ventas, con ícono', async () => {
      const res = await service.buildNavigationForUser({
        id: 'u1',
        role: Role.NORMAL,
      });
      const ids = res.sections.map((s) => s.id);
      expect(ids.indexOf('community')).toBe(ids.indexOf('activity') + 1);
      expect(res.sections.find((s) => s.id === 'community')?.icon).toBe(
        'community'
      );
    });

    it('las páginas de administración que no tenían entrada ya aparecen y solo para admins', async () => {
      const admin = await service.buildNavigationForUser({
        id: 'a1',
        role: Role.ADMIN,
      });
      expect(idsOf(admin, 'administration-people')).toEqual(
        expect.arrayContaining(['admin-reports', 'admin-service-requests'])
      );
      expect(idsOf(admin, 'administration-catalog')).toContain(
        'admin-service-categories'
      );
      const normal = await service.buildNavigationForUser({
        id: 'u1',
        role: Role.NORMAL,
      });
      const all = normal.sections.flatMap((s) => s.items.map((i) => i.id));
      expect(all).not.toContain('admin-reports');
      expect(all).not.toContain('admin-service-requests');
      expect(all).not.toContain('admin-service-categories');
    });

    it('las secciones de administración comparten el grupo "Administración"', async () => {
      const admin = await service.buildNavigationForUser({
        id: 'a1',
        role: Role.SUPERADMIN,
      });
      const adminSections = admin.sections.filter((s) =>
        s.id.startsWith('administration-')
      );
      expect(adminSections.length).toBeGreaterThan(0);
      expect(adminSections.every((s) => s.group === 'Administración')).toBe(
        true
      );
    });

    it('el árbol no repite ids ni rutas', () => {
      const { NAVIGATION_TREE } = jest.requireActual(
        '../../domains/platform/navigation/navigation-tree.data'
      );
      const items = NAVIGATION_TREE.flatMap((s: any) => s.items);
      const ids = items.map((i: any) => i.id);
      const routes = items.map((i: any) => i.to);
      expect(new Set(ids).size).toBe(ids.length);
      expect(new Set(routes).size).toBe(routes.length);
    });
  });

  describe('orden y consistencia del sidebar', () => {
    const sectionsOf = (res: any) => res.sections.map((s: any) => s.id);
    const idsOf = (res: any, sectionId: string): string[] =>
      res.sections
        .find((s: any) => s.id === sectionId)
        ?.items.map((i: any) => i.id) ?? [];

    it('dentro de cada sección ningún ítem repite orden ni ícono', () => {
      for (const section of NAVIGATION_TREE) {
        const orders = section.items.map((i) => i.order);
        expect({ section: section.id, dup: orders.length }).toEqual({
          section: section.id,
          dup: new Set(orders).size,
        });
        const icons = section.items.map((i) => i.icon);
        expect({ section: section.id, dup: icons.length }).toEqual({
          section: section.id,
          dup: new Set(icons).size,
        });
      }
    });

    it('las secciones tienen un orden único y cada ícono del árbol existe en el frontend', () => {
      const orders = NAVIGATION_TREE.map((s) => s.order);
      expect(new Set(orders).size).toBe(orders.length);

      const file = path.resolve(
        __dirname,
        '../../../../frontend/config/sidebarNavIcons.ts'
      );
      if (!fs.existsSync(file)) return;
      const src = fs.readFileSync(file, 'utf8');
      const used = new Set<string>();
      for (const s of NAVIGATION_TREE) {
        if (s.icon) used.add(s.icon);
        for (const i of s.items) used.add(i.icon);
      }
      for (const icon of used) {
        expect({
          icon,
          ok: new RegExp(`\\n\\s+${icon}:\\s*svgIcon`).test(src),
        }).toEqual({ icon, ok: true });
      }
    });

    it('un comercio ve Operaciones, Caja y Finanzas y Compras como secciones separadas y ordenadas', async () => {
      currentCapabilities = BUSINESS_WITH_COMMERCE;
      permissionsService.getRolePermissions.mockResolvedValue([
        'orders:view',
        'delivery:view',
        'appointments:view',
        'customers:view',
        'cash:view',
        'expenses:view',
        'accounts:view',
        'suppliers:view',
        'purchases:view',
      ]);
      planLimitsService.getPlanLimits.mockResolvedValue({
        effectiveModules: [
          'orders',
          'delivery',
          'appointments',
          'customers',
          'expenses',
          'accounts',
          'suppliers',
          'purchases',
        ],
        categoryName: null,
      });
      const res = await service.buildNavigationForUser({
        id: 'u1',
        role: Role.PROFESIONAL,
      });
      expect(idsOf(res, 'operations')).toEqual([
        'orders',
        'delivery',
        'appointments',
        'customers',
      ]);
      expect(idsOf(res, 'finance')).toEqual([
        'cash-register',
        'counter-sales',
        'payments-incoming',
        'expenses',
        'accounts',
      ]);
      expect(idsOf(res, 'purchasing')).toEqual([
        'suppliers',
        'purchases',
        'group-buying',
        'calculators',
      ]);
      const ids = sectionsOf(res);
      expect(ids.indexOf('finance')).toBe(ids.indexOf('operations') + 1);
      expect(ids.indexOf('purchasing')).toBe(ids.indexOf('finance') + 1);
    });

    it('Mi Libreta la ve quien tiene cuenta normal, no el staff de plataforma', async () => {
      currentCapabilities = NONE;
      const normal = await service.buildNavigationForUser({
        id: 'u1',
        role: Role.NORMAL,
      });
      expect(idsOf(normal, 'activity')).toContain('my-ledger');
      const admin = await service.buildNavigationForUser({
        id: 'u2',
        role: Role.ADMIN,
      });
      expect(idsOf(admin, 'activity')).not.toContain('my-ledger');
    });

    it('Mis entregas solo la ve quien está vinculado como repartidor', async () => {
      currentCapabilities = NONE;
      const without = await service.buildNavigationForUser({
        id: 'u1',
        role: Role.NORMAL,
      });
      expect(idsOf(without, 'activity')).not.toContain('my-deliveries');

      currentCapabilities = { ...NONE, IS_DRIVER: true };
      const driver = await service.buildNavigationForUser({
        id: 'u1',
        role: Role.NORMAL,
      });
      expect(idsOf(driver, 'activity')).toContain('my-deliveries');
      expect(service.getRouteMaps().routeCapabilities['/my-deliveries']).toBe(
        'IS_DRIVER'
      );
    });

    it('Mis Pedidos va primero en la actividad del comprador', async () => {
      const res = await service.buildNavigationForUser({
        id: 'u1',
        role: Role.NORMAL,
      });
      expect(idsOf(res, 'activity')[0]).toBe('my-orders');
    });

    it('Créditos de uso solo aparece con el interruptor encendido y para quien presta servicios', async () => {
      const prev = process.env.USAGE_CREDITS_ENABLED;
      try {
        currentCapabilities = PROFESSIONAL_WITHOUT_COMMERCE;
        process.env.USAGE_CREDITS_ENABLED = 'false';
        const off = await service.buildNavigationForUser({
          id: 'u1',
          role: Role.PROFESIONAL,
        });
        expect(idsOf(off, 'business')).not.toContain('usage-credits');

        process.env.USAGE_CREDITS_ENABLED = 'true';
        const on = await service.buildNavigationForUser({
          id: 'u1',
          role: Role.PROFESIONAL,
        });
        expect(idsOf(on, 'business')).toContain('usage-credits');

        currentCapabilities = BUSINESS_WITH_COMMERCE;
        const business = await service.buildNavigationForUser({
          id: 'u1',
          role: Role.PROFESIONAL,
        });
        expect(idsOf(business, 'business')).not.toContain('usage-credits');
      } finally {
        if (prev === undefined) delete process.env.USAGE_CREDITS_ENABLED;
        else process.env.USAGE_CREDITS_ENABLED = prev;
      }
    });
  });
});
