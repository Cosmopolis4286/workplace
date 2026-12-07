import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';
import {
  ORDERS_FACADE,
  OrdersFacade,
} from '../../operations/orders/orders.facade';
import {
  EXPENSES_FACADE,
  ExpensesFacade,
} from '../../operations/expenses/expenses.facade';
import {
  EMPLOYEES_FACADE,
  EmployeesFacade,
} from '../../commerce-core/employees/employees.facade';
import {
  SERVICES_FACADE,
  ServicesFacade,
} from '../../commerce-core/services/services.facade';
import { PrismaService } from '../../../prisma/prisma.service';
import { CommerceResolverService } from '../../../common/commerce-resolver/commerce-resolver.service';
import { CapabilitiesService } from '../../../common/capabilities/capabilities.service';
import {
  PermissionsFacade,
  PERMISSIONS_FACADE,
} from '../../identity-access/permissions/permissions.facade';

/**
 * Agregador de "Reportes del Negocio" — antes la página /reports del
 * frontend orquestaba 3 fetches separados (orders/expenses/employees stats)
 * sin que ningún endpoint propio exigiera reports:view (era un permiso
 * "fantasma" que solo gateaba el ruteo del frontend, no los datos reales).
 * Este servicio hace la misma orquestación server-side, protegida por un
 * único guard real.
 */
@Injectable()
export class BusinessReportsService {
  constructor(
    @Inject(ORDERS_FACADE) private readonly ordersService: OrdersFacade,
    @Inject(EXPENSES_FACADE) private readonly expensesService: ExpensesFacade,
    @Inject(EMPLOYEES_FACADE)
    private readonly employeesService: EmployeesFacade,
    @Inject(SERVICES_FACADE) private readonly servicesService: ServicesFacade,
    private readonly commerceResolver: CommerceResolverService,
    private readonly capabilities: CapabilitiesService,
    @Inject(PERMISSIONS_FACADE) private readonly permissions: PermissionsFacade,
    private readonly prisma: PrismaService
  ) {}

  async getSummary(userId: string, role: Role) {
    // Sin Commerce no hay Order/Expense/Employee: el reporte se basa en
    // ServiceRequest (solicitudes recibidas). Se decide por el HECHO (¿tiene
    // Commerce?) y no por accountType: un PROFESSIONAL que vende producto
    // ("opción 2") tiene Commerce y su reporte real son sus pedidos.
    if (!(await this.capabilities.has(userId, 'HAS_COMMERCE'))) {
      const orders =
        await this.servicesService.getMyServiceRequestsStats(userId);
      return { isFreelancer: true, orders, expenses: null, employees: null };
    }

    const commerceId = await this.commerceResolver.resolve(userId);
    const [orders, expenses, employees] = await Promise.all([
      this.ordersService.getStats(commerceId),
      this.expensesService.getStats(commerceId),
      // Igual que el 403 silencioso que ya manejaba el frontend
      // (employeeForbidden en reports.vue): si el usuario no tiene
      // employees:view, esa sección se omite en vez de fallar toda la
      // respuesta — el resto del reporte sigue siendo válido.
      this.permissions
        .hasEffectivePermission(userId, role, 'employees:view')
        .then((allowed) =>
          allowed ? this.employeesService.getStats(userId) : null
        ),
    ]);

    return { isFreelancer: false, orders, expenses, employees };
  }

  // Solo admins (lo valida el controlador): el resumen de un usuario concreto,
  // como lo vería él mismo (su comercio o sus solicitudes de servicio).
  async getSummaryForUser(targetUserId: string) {
    const target = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, role: true },
    });
    if (!target) throw new NotFoundException('Usuario no encontrado');
    return this.getSummary(target.id, target.role);
  }

  // SUPERADMIN/ADMIN: mismo reporte pero agregado sobre TODA la plataforma
  // (todos los comercios) en vez de resolver un Commerce propio que no
  // tienen. Gateado por platform:monitor, no por reports:view — ver
  // ROLE_DEFAULTS en seed.js, que ya no concede reports:view a estos roles.
  async getPlatformSummary() {
    const [orders, expenses, employees] = await Promise.all([
      this.ordersService.getPlatformStats(),
      this.expensesService.getPlatformStats(),
      this.employeesService.getPlatformStats(),
    ]);

    return { isFreelancer: false, orders, expenses, employees };
  }
}
