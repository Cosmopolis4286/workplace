import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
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
import { ExpenseStatus, OrderStatus } from '@prisma/client';
import { caracasYmd } from '../../../common/utils/caracas-date.util';
import { mul, sum, toNumber } from '../../../common/money/money';
import { buildStatement, monthRange } from './income-statement.util';
import { buildDayClose, dayRange } from './day-close.util';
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

  /**
   * Estado de ingresos y gastos de un mes (AAAA-MM, hora de Caracas): lo que
   * entró, lo que se gastó y lo que quedó. Sirve para entender el mes y para
   * mostrar ingresos al pedir un crédito. Un independiente sin comercio ve
   * solo los servicios que cerró; el resto no le aplica.
   */
  async getIncomeStatement(userId: string, month?: string) {
    const key = month ?? caracasYmd(new Date()).slice(0, 7);
    const { from, to } = monthRange(key);
    const inRange = { gte: from, lt: to };

    const hasCommerce = await this.capabilities.has(userId, 'HAS_COMMERCE');
    const servicesRows = await this.prisma.serviceRequest.findMany({
      where: {
        providerId: userId,
        status: 'CLOSED',
        price: { not: null },
        statusUpdatedAt: inRange,
      },
      select: { price: true },
      take: 5000,
    });
    const services = sum(servicesRows.map((r) => r.price ?? 0));

    if (!hasCommerce) {
      return {
        month: key,
        isFreelancer: true,
        ...buildStatement({
          orders: 0,
          counterSalesUsd: 0,
          counterSalesVes: 0,
          vesPerUsd: null,
          services,
          purchases: 0,
          expensesByCategory: [],
        }),
        vesPerUsd: null,
      };
    }

    const commerceId = await this.commerceResolver.resolve(userId);
    const [orders, counter, purchaseRows, expenses, rate] = await Promise.all([
      this.prisma.order.aggregate({
        where: {
          commerceId,
          status: OrderStatus.DELIVERED,
          completedAt: inRange,
        },
        _sum: { total: true },
      }),
      this.prisma.counterSale.groupBy({
        by: ['currency'],
        where: { commerceId, soldAt: inRange },
        _sum: { total: true },
      }),
      this.prisma.purchase.findMany({
        where: { commerceId, purchasedAt: inRange },
        select: { quantity: true, unitCostUsd: true },
        take: 20000,
      }),
      this.prisma.expense.findMany({
        where: {
          commerceId,
          status: { not: ExpenseStatus.CANCELLED },
          date: inRange,
        },
        select: { amount: true, category: { select: { name: true } } },
        take: 20000,
      }),
      this.prisma.exchangeRate.findUnique({
        where: { code: 'VES' },
        select: { rateToUsd: true, isActive: true },
      }),
    ]);

    const byCategory = new Map<string, ReturnType<typeof sum>>();
    for (const e of expenses) {
      const name = e.category?.name ?? 'Sin categoría';
      byCategory.set(name, sum([byCategory.get(name) ?? 0, e.amount]));
    }
    const totalOf = (currency: string) =>
      counter.find((c) => c.currency === currency)?._sum.total ?? 0;
    const vesPerUsd =
      rate?.isActive && Number(rate.rateToUsd) > 0
        ? toNumber(rate.rateToUsd, 8)
        : null;

    return {
      month: key,
      isFreelancer: false,
      ...buildStatement({
        orders: orders._sum.total ?? 0,
        counterSalesUsd: totalOf('USD'),
        counterSalesVes: totalOf('VES'),
        vesPerUsd,
        services,
        purchases: sum(purchaseRows.map((p) => mul(p.quantity, p.unitCostUsd))),
        expensesByCategory: [...byCategory].map(([name, total]) => ({
          name,
          total,
        })),
      }),
      vesPerUsd,
    };
  }

  /**
   * Cierre del día de un comercio (AAAA-MM-DD en hora de Caracas, hoy por
   * defecto): ventas por medio de pago, compras, gastos, mermas y cómo cuadró
   * la caja. Solo del propio comercio.
   */
  async getDayClose(userId: string, date?: string) {
    if (!(await this.capabilities.has(userId, 'HAS_COMMERCE'))) {
      throw new BadRequestException('El cierre del día es para comercios');
    }
    const { ymd, from, to } = dayRange(date ?? caracasYmd(new Date()));
    const inRange = { gte: from, lt: to };
    const commerceId = await this.commerceResolver.resolve(userId);
    const [orders, counter, purchaseRows, expenses, losses, sessions] =
      await Promise.all([
        this.prisma.order.groupBy({
          by: ['paymentMethod'],
          where: {
            commerceId,
            status: OrderStatus.DELIVERED,
            completedAt: inRange,
          },
          _sum: { total: true },
          _count: true,
        }),
        this.prisma.counterSale.groupBy({
          by: ['currency', 'paymentMethod'],
          where: { commerceId, soldAt: inRange },
          _sum: { total: true },
          _count: true,
        }),
        this.prisma.purchase.findMany({
          where: { commerceId, purchasedAt: inRange },
          select: { quantity: true, unitCostUsd: true },
          take: 20000,
        }),
        this.prisma.expense.aggregate({
          where: {
            commerceId,
            status: { not: ExpenseStatus.CANCELLED },
            date: inRange,
          },
          _sum: { amount: true },
        }),
        this.prisma.stockLoss.findMany({
          where: { commerceId, lostAt: inRange },
          select: { quantity: true, unitCostUsd: true },
          take: 5000,
        }),
        this.prisma.cashSession.findMany({
          where: { commerceId, status: 'CLOSED', closedAt: inRange },
          select: { closedAt: true, difference: true, differenceVes: true },
          orderBy: { closedAt: 'asc' },
          take: 20,
        }),
      ]);
    return {
      date: ymd,
      ...buildDayClose({
        orders: orders.map((o) => ({
          method: o.paymentMethod,
          total: o._sum.total ?? 0,
          count: o._count,
        })),
        counter: counter.map((c) => ({
          currency: c.currency,
          method: c.paymentMethod,
          total: c._sum.total ?? 0,
          count: c._count,
        })),
        purchases: sum(purchaseRows.map((p) => mul(p.quantity, p.unitCostUsd))),
        expenses: expenses._sum.amount ?? 0,
        lossesCostUsd: sum(losses.map((l) => mul(l.quantity, l.unitCostUsd))),
        lossesCount: losses.length,
        cashSessions: sessions.map((s) => ({
          closedAt: s.closedAt as Date,
          difference: s.difference,
          differenceVes: s.differenceVes,
        })),
      }),
    };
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
