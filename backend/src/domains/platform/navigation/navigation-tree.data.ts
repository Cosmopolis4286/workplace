import { Role } from '@prisma/client';
import { NavItemDef, NavSectionDef } from './navigation.types';

/**
 * Rutas protegidas por permiso/módulo que NO tienen entrada propia en el
 * sidebar (se navega a ellas desde otro lugar de la UI — ej. un botón en
 * otra página), pero que los middlewares igual deben poder resolver vía
 * routePermissions/routeModules. No se renderizan: solo alimentan
 * NavigationService.getRouteMaps().
 */
export const EXTRA_PROTECTED_ROUTES: NavItemDef[] = [];

/**
 * Fuente única de la estructura de navegación (sidebar). Traducción 1:1 de lo
 * que antes vivía hardcoded en frontend/components/SidebarContent.vue —
 * cualquier ítem de menú nuevo se agrega aquí, no en el frontend.
 */
export const NAVIGATION_TREE: NavSectionDef[] = [
  {
    id: 'top',
    label: null,
    order: 0,
    flat: true,
    items: [
      // Únicos ítems que quedan sueltos (sin agrupar): uso diario, no tiene
      // sentido esconderlos detrás de un acordeón. Todo lo demás que antes
      // vivía acá se movió a 'catalog'/'activity' (ver más abajo) — la
      // auditoría de sidebar encontró 9 ítems sueltos sin jerarquía en esta
      // sección al ser 'flat', causando la sensación de menú "sobrecargado".
      {
        id: 'ai-assistant',
        to: '/ai-assistant',
        label: 'Asistente IA',
        icon: 'ai_assistant',
        order: -1,
        condition: { permission: null },
      },
      {
        id: 'dashboard',
        to: '/dashboard',
        label: 'Dashboard',
        icon: 'dashboard',
        order: 0,
        condition: { permission: 'dashboard:view' },
      },
    ],
  },
  {
    id: 'catalog',
    label: 'Mi Catálogo',
    icon: 'inventory',
    order: 1,
    flat: false,
    items: [
      {
        id: 'menu',
        to: '/menu',
        // "Menú" solo tiene sentido en comida; una tienda o farmacia gestiona
        // "Productos" (misma página y datos).
        label: 'Productos',
        labelByCategory: { Comida: 'Menú' },
        icon: 'menu',
        order: 1,
        condition: {
          permission: 'menu:view',
          requiresModule: true,
          excludeRoles: [Role.NORMAL],
          requiresCapability: 'HAS_COMMERCE',
        },
      },
      {
        id: 'inventory',
        to: '/inventory',
        label: 'Inventario',
        icon: 'inventory',
        order: 2,
        condition: {
          permission: 'inventory:view',
          requiresModule: true,
          excludeRoles: [Role.NORMAL],
          requiresCapability: 'HAS_COMMERCE',
        },
      },
      {
        id: 'losses',
        to: '/mermas',
        label: 'Vencimientos y mermas',
        icon: 'losses',
        order: 3,
        condition: {
          permission: 'inventory:view',
          requiresModule: true,
          excludeRoles: [Role.NORMAL],
          requiresCapability: 'HAS_COMMERCE',
        },
      },
      {
        id: 'my-services',
        to: '/my-services',
        label: 'Servicios',
        icon: 'services',
        order: 4,
        condition: { permission: 'services:view', requiresModule: true },
      },
    ],
  },
  {
    id: 'activity',
    label: 'Mi Actividad',
    icon: 'requests',
    order: 2,
    flat: false,
    items: [
      // Solo para quien un admin designó promotor (capacidad IS_PROMOTER). No
      // exige módulo: su autorización real es el vínculo con cada comercio.
      // Repartidor vinculado a un comercio (por invitación): su propia vista de
      // entregas asignadas y efectivo por rendir. No exige módulo: el repartidor
      // no es el comercio; la API autoriza por ser el repartidor asignado.
      {
        id: 'my-deliveries',
        to: '/my-deliveries',
        label: 'Mis entregas',
        icon: 'delivery',
        order: 8,
        condition: { permission: null, requiresCapability: 'IS_DRIVER' },
      },
      {
        id: 'promoter',
        to: '/promotor',
        label: 'Promotor',
        icon: 'promoter',
        order: 9,
        condition: { permission: null, requiresCapability: 'IS_PROMOTER' },
      },
      {
        id: 'service-requests',
        to: '/service-requests',
        label: 'Solicitudes',
        icon: 'requests',
        order: 2,
        condition: {
          permission: 'service_requests:view',
          requiresModule: true,
        },
      },
      // Sin requiresModule a propósito: el punto de esta página es invitar a
      // alguien que TODAVÍA no tiene el módulo de servicios activo a
      // convertirse en proveedor — condicionarla al módulo la escondería
      // justo de quien más le sirve.
      // excludeRoles SUPERADMIN/ADMIN en opportunities/rides: son acciones de
      // alguien que CONSUME la plataforma (buscar trabajo, pedir una
      // corrida/flete), no de quien la administra — opportunities:view/
      // corridas:view quedaban concedidos a estos roles solo por ser parte
      // de la unión total de permisos (SUPERADMIN) o de COMMERCE_KEYS
      // (ADMIN_KEYS), sin relación con su rol real de supervisión.
      {
        id: 'opportunities',
        to: '/opportunities',
        label: 'Oportunidades',
        icon: 'opportunities',
        order: 3,
        // Es inteligencia de demanda para quien OFRECE (qué piden en su zona):
        // un cliente sin perfil de negocio ni profesional no la usa.
        condition: {
          permission: 'opportunities:view',
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
          requiresAnyCapability: [
            'HAS_COMMERCE',
            'HAS_BUSINESS_PROFILE',
            'HAS_PROFESSIONAL_PROFILE',
          ],
        },
      },
      {
        id: 'rides',
        to: '/rides',
        label: 'Transporte y Fletes',
        icon: 'rides',
        order: 4,
        // Sin requiresModule: PEDIR una corrida o flete es de cualquier
        // usuario (un restaurante que manda un pedido, una tienda que envía
        // mercancía). CONDUCIR sigue restringido: la pestaña de conductor
        // exige rubro Transporte y la API exige un RideDriverProfile aprobado.
        condition: {
          permission: 'corridas:view',
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'wallet',
        to: '/wallet',
        label: 'Billetera',
        icon: 'wallet',
        order: 7,
        condition: {
          permission: 'wallets:use',
          requiresModule: true,
          requiresFeature: 'protectedPayments',
        },
      },
      // Preventa por lotes: reservar kilos de lo que alguien trae de otro lugar
      // (cadena de frío opcional). Reservar es de cualquiera con sesión y no
      // mueve dinero; ORGANIZAR exige comercio y módulo y lo valida la API.
      {
        id: 'lots',
        to: '/lotes',
        label: 'Lotes',
        icon: 'lots',
        order: 5,
        condition: {
          permission: null,
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      // Presupuestos con enlace: lo arma quien vende o presta un servicio
      // (comercio, negocio o profesional) y lo comparte; el cliente responde
      // sin cuenta. No mueve dinero. Un cliente sin perfil no lo ve.
      {
        id: 'quotes',
        to: '/presupuestos',
        label: 'Presupuestos',
        icon: 'quotes',
        order: 6,
        condition: {
          permission: null,
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
          requiresAnyCapability: [
            'HAS_COMMERCE',
            'HAS_BUSINESS_PROFILE',
            'HAS_PROFESSIONAL_PROFILE',
          ],
        },
      },
      // Lo que la persona debe en los comercios que le fiaron (solo lectura).
      {
        id: 'my-ledger',
        to: '/my-ledger',
        label: 'Mi Libreta',
        icon: 'ledger',
        order: 10,
        condition: {
          permission: null,
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'my-orders',
        to: '/my-orders',
        label: 'Mis Pedidos',
        icon: 'orders',
        order: 1,
        condition: { permission: null, rolesOnly: [Role.NORMAL] },
      },
    ],
  },
  {
    id: 'community',
    label: 'Comunidad',
    icon: 'community',
    order: 2.5,
    flat: false,
    items: [
      // Nexo Comunidad: red de utilidad por zona (pedidos, ofertas, ventas, avisos).
      // Leer es público; publicar pide teléfono verificado y lo valida la API. Si la
      // administración no lo activó, la pantalla lo explica.
      {
        id: 'nexo',
        to: '/nexo',
        label: 'Nexo',
        icon: 'nexo',
        order: 1,
        condition: {
          permission: null,
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      // Comprador: cuenta qué necesita y los comercios de su municipio responden.
      // Los administradores no compran, así que no la ven.
      {
        id: 'wanted',
        to: '/se-busca',
        label: 'Se busca',
        icon: 'wanted',
        order: 2,
        condition: {
          permission: null,
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      // Código y enlace de invitación: cualquiera con sesión puede traer gente.
      // Teléfonos y horarios de la zona (farmacias de turno, emergencias...).
      {
        id: 'directory',
        to: '/directorio',
        label: 'Directorio útil',
        icon: 'directory',
        order: 4,
        condition: { permission: null },
      },
      {
        id: 'invite',
        to: '/invitar',
        label: 'Invitar a tu gente',
        icon: 'invite',
        order: 3,
        condition: { permission: null },
      },
    ],
  },
  {
    id: 'sales',
    label: 'Ventas & Analytics',
    icon: 'ventas_group',
    order: 3,
    flat: false,
    items: [
      {
        id: 'sales',
        to: '/sales',
        label: 'Ventas',
        icon: 'sales',
        order: 0,
        // /sales es la pantalla de pedidos (POS): toda su API vive en /orders,
        // que exige el módulo "orders" y un Commerce. Con solo el módulo
        // "sales" (un prestador de servicios, un superadmin) el ítem se veía
        // y la pantalla terminaba en 403. Mismos requisitos que /orders.
        condition: {
          permission: 'sales:view',
          requiresModule: true,
          requiresAnyModule: ['orders'],
          requiresCapability: 'HAS_COMMERCE',
        },
      },
      {
        id: 'analytics',
        to: '/analytics',
        label: 'Analytics',
        icon: 'analytics',
        order: 1,
        condition: { permission: 'analytics:view', requiresModule: true },
      },
      {
        id: 'reports',
        to: '/reports',
        label: 'Reportes',
        icon: 'reports',
        order: 2,
        condition: { permission: 'reports:view', requiresModule: true },
      },
    ],
  },
  {
    id: 'operations',
    label: 'Operaciones',
    icon: 'ops_group',
    order: 4,
    flat: false,
    items: [
      {
        id: 'orders',
        to: '/orders',
        label: 'Pedidos',
        icon: 'orders',
        order: 0,
        condition: {
          permission: 'orders:view',
          requiresModule: true,
          excludeRoles: [Role.NORMAL],
          requiresCapability: 'HAS_COMMERCE',
        },
      },
      // excludeRoles SUPERADMIN/ADMIN en appointments/delivery/cash-register/
      // suppliers/purchases/accounts/group-buying: son módulos de UN comercio
      // (Commerce.id real). Un admin no tiene Commerce propio — antes de este
      // fix, commerceResolver.resolve(adminUserId) hacía fallback silencioso a
      // adminUserId como "commerceId" (ver CommerceResolverService.resolve) y
      // estas páginas cargaban siempre vacías para un admin, sin error visible.
      // 'customers' y 'sales' se excluyen igual por ahora: tendrán una vista
      // agregada de plataforma propia (ver PlatformCustomersService/
      // PlatformSalesService) en vez de ocultarse permanentemente.
      {
        id: 'appointments',
        to: '/appointments',
        label: 'Agendamientos',
        icon: 'appointments',
        order: 2,
        condition: {
          permission: 'appointments:view',
          requiresModule: true,
          requiresCapability: 'HAS_COMMERCE',
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'customers',
        to: '/customers',
        label: 'Clientes',
        icon: 'customers',
        order: 3,
        condition: {
          permission: 'customers:view',
          requiresModule: true,
          requiresCapability: 'HAS_COMMERCE',
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'delivery',
        to: '/delivery',
        label: 'Delivery',
        icon: 'delivery',
        order: 1,
        condition: {
          permission: 'delivery:view',
          requiresModule: true,
          requiresCapability: 'HAS_COMMERCE',
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
    ],
  },
  {
    id: 'finance',
    label: 'Caja y Finanzas',
    icon: 'cash',
    order: 4.2,
    flat: false,
    items: [
      {
        id: 'cash-register',
        to: '/cash-register',
        label: 'Caja',
        icon: 'cash',
        order: 1,
        // No existe un módulo 'cash' en planes ni rubros: con requiresModule
        // la Caja no le aparecía a nadie. Va con el POS (módulo de pedidos).
        condition: {
          permission: 'cash:view',
          requiresAnyModule: ['orders'],
          requiresCapability: 'HAS_COMMERCE',
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      // Registro de ventas de mostrador (sirve sin señal: ver offlineCache en el
      // frontend). Mismo permiso que la Caja, pero sin requerir el módulo de
      // pedidos: un negocio de solo catálogo también vende en el local.
      {
        id: 'counter-sales',
        to: '/quick-sales',
        label: 'Ventas del día',
        icon: 'sales',
        order: 2,
        condition: {
          permission: 'cash:view',
          requiresCapability: 'HAS_COMMERCE',
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      // Pagos directos que los clientes reportan (pago móvil, transferencia,
      // Zelle) y el vendedor confirma. Sin permiso ni módulo: todo vendedor
      // puede recibir pagos, venda productos o servicios.
      {
        id: 'payments-incoming',
        to: '/payments/incoming',
        label: 'Pagos recibidos',
        icon: 'payments',
        order: 3,
        condition: {
          permission: null,
          requiresAnyCapability: ['HAS_COMMERCE', 'HAS_PROFESSIONAL_PROFILE'],
        },
      },
      // Gastos y presupuestos del comercio (Expense.commerceId): antes solo
      // estaba como ruta protegida sin entrada de menú, por eso no aparecía.
      {
        id: 'expenses',
        to: '/expenses',
        label: 'Gastos',
        icon: 'billing',
        order: 4,
        condition: {
          permission: 'expenses:view',
          requiresModule: true,
          requiresCapability: 'HAS_COMMERCE',
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'accounts',
        to: '/accounts',
        label: 'Cuentas por Cobrar/Pagar',
        icon: 'accounts',
        order: 5,
        condition: {
          permission: 'accounts:view',
          requiresModule: true,
          requiresCapability: 'HAS_COMMERCE',
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
    ],
  },
  {
    id: 'purchasing',
    label: 'Compras y Proveedores',
    icon: 'purchases',
    order: 4.4,
    flat: false,
    items: [
      // Business Shield (WORKPLACE_VISION.md §4-12): costo de reposición,
      // comparación de proveedores y riesgo de reposición sobre fiado.
      {
        id: 'suppliers',
        to: '/suppliers',
        label: 'Proveedores',
        icon: 'suppliers',
        order: 1,
        condition: {
          permission: 'suppliers:view',
          requiresModule: true,
          requiresCapability: 'HAS_COMMERCE',
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'purchases',
        to: '/purchases',
        label: 'Compras',
        icon: 'purchases',
        order: 2,
        condition: {
          permission: 'purchases:view',
          requiresModule: true,
          requiresCapability: 'HAS_COMMERCE',
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      // Fase 3 (Network): reutiliza el permiso purchases:view — mismo modulo
      // habilitado por plan/categoria, sin agregar un tercer "techo" nuevo.
      {
        id: 'group-buying',
        to: '/group-buying',
        label: 'Compra Agrupada',
        icon: 'customers',
        order: 3,
        condition: {
          permission: 'purchases:view',
          requiresModule: true,
          requiresCapability: 'HAS_COMMERCE',
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      // Calculadoras de viaje, cotización y reposición: sin datos propios, viven
      // en el módulo de Compras (mismo permiso y mismo techo de plan).
      {
        id: 'calculators',
        to: '/calculators',
        label: 'Calculadoras',
        icon: 'pricing',
        order: 4,
        condition: {
          permission: 'purchases:view',
          requiresModule: true,
          requiresCapability: 'HAS_COMMERCE',
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
    ],
  },
  {
    id: 'company',
    label: 'Empresa',
    icon: 'empresa_group',
    order: 5,
    flat: false,
    items: [
      {
        id: 'employees',
        to: '/employees',
        label: 'Empleados',
        icon: 'employees',
        order: 0,
        condition: {
          permission: 'employees:view',
          requiresModule: true,
          requiresCapability: 'HAS_COMMERCE',
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      // Movido desde la sección "top": conceptualmente es gestión de
      // personal (publicar/ver vacantes propias), igual que Empleados —
      // antes vivía suelto junto a Oportunidades sin relación visual.
      // requiresAnyModule: ['employees'] (no requiresAnyCapability) — Role.NORMAL
      // tiene jobs:view en su matriz por diseño (ver seed.js, alta directa),
      // pero /jobs es "gestiona las vacantes que publicas": un freelancer
      // individual sin equipo (ej. un repartidor) tampoco tiene nada que
      // publicar ahí, aunque sea FREELANCER — se condiciona a que el plan
      // realmente incluya gestión de personal, igual criterio que Empleados.
      {
        id: 'jobs',
        to: '/jobs',
        label: 'Empleos',
        icon: 'jobs',
        order: 1,
        condition: {
          permission: 'jobs:view',
          requiresModule: true,
          requiresAnyModule: ['employees'],
          // Publicar vacantes es de negocios: el cliente (NORMAL) no pasa el
          // filtro de módulos del frontend, así que sin esto /jobs le abría.
          requiresAnyCapability: [
            'HAS_COMMERCE',
            'HAS_BUSINESS_PROFILE',
            'HAS_PROFESSIONAL_PROFILE',
          ],
        },
      },
      {
        id: 'branches',
        to: '/branches',
        label: 'Sucursales',
        icon: 'branches',
        order: 2,
        condition: {
          permission: 'branches:view',
          requiresModule: true,
          requiresCapability: 'HAS_COMMERCE',
          excludeRoles: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
    ],
  },
  // "Administración" se dividió en 4 secciones hermanas (antes 13 ítems
  // planos en una sola lista) para que cada bloque temático (personas,
  // catálogo, dinero, sistema) se pueda colapsar por separado desde el
  // frontend, en vez de un único acordeón largo — ver navigation.types.ts
  // NavSectionId y la auditoría de sidebar que motivó este cambio.
  {
    id: 'administration-people',
    label: 'Personas',
    icon: 'users_admin',
    group: 'Administración',
    order: 6,
    flat: false,
    items: [
      {
        id: 'admin-users',
        to: '/users',
        label: 'Usuarios',
        icon: 'users_admin',
        order: 0,
        condition: { permission: 'users:view' },
      },
      {
        id: 'admin-kyc',
        to: '/kyc-admin',
        label: 'Verificaciones KYC',
        icon: 'kyc',
        order: 1,
        condition: {
          permission: null,
          rolesOnly: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'admin-profile-activations',
        to: '/profile-activations-admin',
        label: 'Solicitudes de perfil',
        icon: 'profile',
        order: 2,
        condition: {
          permission: null,
          rolesOnly: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'admin-stores',
        to: '/stores-admin',
        label: 'Tiendas y perfiles públicos',
        icon: 'branches',
        order: 3,
        condition: {
          permission: null,
          rolesOnly: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'admin-promoters',
        to: '/promoters-admin',
        label: 'Promotores',
        icon: 'customers',
        order: 5,
        condition: {
          permission: null,
          rolesOnly: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'admin-pilot',
        to: '/pilot-admin',
        label: 'Panel del piloto',
        icon: 'analytics',
        order: 6,
        condition: {
          permission: null,
          rolesOnly: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'admin-group-buying',
        to: '/group-buying-admin',
        label: 'Compra Agrupada (admin)',
        icon: 'purchases',
        order: 4,
        condition: {
          permission: null,
          rolesOnly: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'admin-reports',
        to: '/reports-admin',
        label: 'Reportes de usuarios',
        icon: 'report_issue',
        order: 7,
        condition: {
          permission: null,
          rolesOnly: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'admin-service-requests',
        to: '/service-requests-admin',
        label: 'Solicitudes de servicio',
        icon: 'requests',
        order: 8,
        condition: {
          permission: null,
          rolesOnly: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'admin-community-moderation',
        to: '/community-moderation',
        label: 'Moderación de Nexo',
        icon: 'community',
        order: 9,
        condition: {
          permission: null,
          rolesOnly: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
    ],
  },
  {
    id: 'administration-catalog',
    label: 'Catálogo',
    icon: 'categories',
    group: 'Administración',
    order: 7,
    flat: false,
    items: [
      {
        id: 'admin-categories',
        to: '/categories',
        label: 'Categorías',
        icon: 'categories',
        order: 0,
        condition: { permission: 'categories_global:view' },
      },
      {
        id: 'admin-search-tabs',
        to: '/search-tabs',
        label: 'Tabs de Búsqueda',
        icon: 'search_tabs',
        order: 1,
        condition: { permission: 'search_tabs:view' },
      },
      {
        id: 'admin-locations',
        to: '/locations',
        label: 'Ubicaciones (VE)',
        icon: 'locations',
        order: 2,
        condition: { permission: 'locations:view' },
      },
      {
        id: 'admin-directory',
        to: '/directory-admin',
        label: 'Directorio útil',
        icon: 'directory',
        order: 9,
        condition: { permission: 'directory:manage' },
      },
      {
        id: 'admin-proposed-categories',
        to: '/proposed-categories-admin',
        label: 'Categorías Propuestas',
        icon: 'proposals',
        order: 3,
        condition: { permission: 'categories_user:manage' },
      },
      {
        id: 'admin-service-categories',
        to: '/service-categories-admin',
        label: 'Categorías de servicio',
        icon: 'services',
        order: 4,
        condition: {
          permission: null,
          rolesOnly: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
    ],
  },
  {
    id: 'administration-money',
    label: 'Dinero',
    icon: 'billing',
    group: 'Administración',
    order: 8,
    flat: false,
    items: [
      {
        id: 'admin-plans',
        to: '/plans',
        label: 'Planes',
        icon: 'plan',
        order: 0,
        condition: { permission: 'plans:view' },
      },
      {
        id: 'admin-exchange-rates',
        to: '/exchange-rates',
        label: 'Tasas de Cambio',
        icon: 'analytics',
        order: 1,
        condition: { permission: 'exchange_rates:view' },
      },
      {
        id: 'admin-commissions',
        to: '/commissions',
        label: 'Comisiones',
        icon: 'commissions',
        order: 2,
        condition: { permission: 'platform_fees:view' },
      },
      {
        id: 'admin-billing',
        to: '/billing-admin',
        label: 'Cobros y pagos',
        icon: 'billing',
        order: 3,
        condition: {
          permission: 'billing_admin:view',
          rolesOnly: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'admin-disputes',
        to: '/disputes-admin',
        label: 'Disputas',
        icon: 'disputes',
        order: 4,
        condition: {
          permission: null,
          rolesOnly: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'admin-ride-drivers',
        to: '/ride-drivers-admin',
        label: 'Conductores',
        icon: 'rides',
        order: 5,
        condition: {
          permission: null,
          rolesOnly: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'admin-wallets',
        to: '/wallets-admin',
        label: 'Billeteras',
        icon: 'wallet',
        order: 6,
        condition: {
          permission: null,
          rolesOnly: [Role.SUPERADMIN, Role.ADMIN],
          requiresFeature: 'protectedPayments',
        },
      },
      {
        id: 'admin-wallet-deposits',
        to: '/wallet-deposit-requests-admin',
        label: 'Depósitos a billetera',
        icon: 'payments',
        order: 7,
        condition: {
          permission: null,
          rolesOnly: [Role.SUPERADMIN, Role.ADMIN],
          requiresFeature: 'protectedPayments',
        },
      },
    ],
  },
  {
    id: 'administration-system',
    label: 'Sistema',
    icon: 'settings',
    group: 'Administración',
    order: 9,
    flat: false,
    items: [
      {
        id: 'admin-permissions',
        to: '/permissions',
        label: 'Permisos',
        icon: 'permissions',
        order: 0,
        condition: { permission: 'permissions:manage' },
      },
      {
        id: 'admin-landing',
        to: '/landing-admin',
        label: 'Landing',
        icon: 'home',
        order: 1,
        condition: {
          permission: null,
          rolesOnly: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
      {
        id: 'admin-audit-log',
        to: '/audit-log',
        label: 'Auditoría',
        icon: 'audit',
        order: 2,
        condition: { permission: 'audit:view' },
      },
      {
        id: 'admin-logs',
        to: '/logs',
        label: 'Logs',
        icon: 'logs',
        order: 3,
        condition: { permission: 'logs:view' },
      },
      {
        id: 'admin-platform-settings',
        to: '/platform-settings',
        label: 'Ajustes de la plataforma',
        icon: 'settings',
        order: 4,
        condition: {
          permission: null,
          rolesOnly: [Role.SUPERADMIN, Role.ADMIN],
        },
      },
    ],
  },
  {
    id: 'my-account',
    label: 'Mi Cuenta',
    icon: 'profile',
    order: 10,
    flat: false,
    items: [
      {
        id: 'profile',
        to: '/profile',
        label: 'Mi Perfil',
        icon: 'profile',
        order: 0,
        condition: { permission: null },
      },
      // Configuración es de TODA cuenta: avisos, Telegram, seguridad (2FA) y
      // datos del dispositivo. Las secciones de negocio de la página siguen
      // gateadas en el backend por permiso y capacidad (PATCH /settings/*).
      {
        id: 'settings',
        to: '/settings',
        label: 'Configuración',
        icon: 'settings',
        order: 2,
        condition: { permission: null },
      },
      {
        id: 'verification',
        to: '/verification',
        label: 'Verificación de Identidad',
        icon: 'kyc',
        order: 1,
        condition: { permission: null },
      },
      {
        id: 'report-issue',
        to: '/report-issue',
        label: 'Reportar un Problema',
        icon: 'report_issue',
        order: 3,
        condition: { permission: null },
      },
    ],
  },
  {
    id: 'business',
    label: 'Negocio',
    icon: 'plan',
    order: 11,
    flat: false,
    items: [
      {
        id: 'my-store',
        to: '/my-store',
        label: 'Mi tienda',
        icon: 'menu',
        order: 0,
        condition: {
          permission: null,
          requiresAnyCapability: ['HAS_COMMERCE', 'HAS_PROFESSIONAL_PROFILE'],
        },
      },
      // Para el dueño: quién le ayuda (promotores) y qué cambiaron. Sin permiso
      // propio: es información de su propia cuenta.
      {
        id: 'promoters-help',
        to: '/promotores',
        label: 'Ayuda de promotores',
        icon: 'customers',
        order: 6,
        condition: {
          permission: null,
          requiresAnyCapability: ['HAS_COMMERCE'],
        },
      },
      {
        id: 'modules',
        to: '/modules',
        label: 'Módulos',
        icon: 'modules',
        order: 1,
        condition: {
          permission: null,
          requiresAnyCapability: [
            'HAS_BUSINESS_PROFILE',
            'HAS_PROFESSIONAL_PROFILE',
          ],
        },
      },
      // Comisiones semanales de la plataforma: todo vendedor (con o sin
      // Commerce) las tiene, igual que Mi Plan.
      {
        id: 'billing',
        to: '/billing',
        label: 'Estado de cuenta',
        icon: 'billing',
        order: 3,
        condition: {
          permission: null,
          requiresAnyCapability: [
            'HAS_COMMERCE',
            'HAS_BUSINESS_PROFILE',
            'HAS_PROFESSIONAL_PROFILE',
          ],
        },
      },
      {
        id: 'my-plan',
        to: '/my-plan',
        label: 'Mi Plan',
        icon: 'plan',
        order: 2,
        condition: {
          permission: null,
          requiresAnyCapability: [
            'HAS_BUSINESS_PROFILE',
            'HAS_PROFESSIONAL_PROFILE',
          ],
        },
      },
      // Créditos para pagar los cargos de la plataforma (oportunidad aceptada,
      // servicio completado): solo existen con el interruptor encendido y los
      // usa quien presta servicios.
      {
        id: 'usage-credits',
        to: '/credits',
        label: 'Créditos de uso',
        icon: 'credits',
        order: 4,
        condition: {
          permission: null,
          requiresFeature: 'usageCredits',
          requiresAnyCapability: ['HAS_PROFESSIONAL_PROFILE'],
        },
      },
      {
        id: 'pricing',
        to: '/pricing',
        label: 'Planes y Precios',
        icon: 'pricing',
        order: 5,
        condition: {
          permission: null,
          excludeAnyCapability: [
            'HAS_BUSINESS_PROFILE',
            'HAS_PROFESSIONAL_PROFILE',
          ],
        },
      },
    ],
  },
];
