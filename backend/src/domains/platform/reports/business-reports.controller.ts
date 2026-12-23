import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { BusinessReportsService } from './business-reports.service';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { ModuleAccessGuard } from '../../../common/guards/module-access.guard';
import { RequireModule } from '../../../common/decorators/require-module.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Role } from '@prisma/client';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Ruta pública sigue siendo /reports/summary — solo el nombre de clase
// cambia a BusinessReports* para no colisionar con el ReportsModule/
// ReportsService/ReportsController ya existentes en
// domains/engagement/reports (denuncias/moderación de pedidos y servicios,
// un dominio completamente distinto pese al nombre compartido).
@UseGuards(JwtAuthGuard, PermissionsGuard, ModuleAccessGuard)
@RequireModule('reports')
@Controller('reports')
export class BusinessReportsController {
  constructor(private readonly reportsService: BusinessReportsService) {}

  // SUPERADMIN/ADMIN siguen teniendo reports:view (a diferencia de orders:/
  // customers:/etc., no se les quitó — ver ROLE_DEFAULTS en seed.js), pero no
  // tienen un Commerce propio que resolver: se les devuelve el agregado de
  // plataforma en el mismo endpoint en vez de duplicar la ruta para el
  // frontend (mismo criterio que AnalyticsService.resolveStrategy).
  // Estado de ingresos y gastos de un mes (AAAA-MM). Solo del propio usuario:
  // los admins ven a otros desde el resumen, no desde aquí.
  // Cierre del día (AAAA-MM-DD): ventas por medio, gastos, mermas y caja.
  @Get('day-close')
  @RequirePermission('reports:view')
  getDayClose(
    @CurrentUser() user: { id: string },
    @Query('date') date?: string
  ) {
    return this.reportsService.getDayClose(user.id, date);
  }

  @Get('income-statement')
  @RequirePermission('reports:view')
  getIncomeStatement(
    @CurrentUser() user: { id: string },
    @Query('month') month?: string
  ) {
    return this.reportsService.getIncomeStatement(user.id, month);
  }

  @Get('summary')
  @RequirePermission('reports:view')
  getSummary(
    @CurrentUser() user: { id: string; role: Role },
    @Query('userId') userId?: string
  ) {
    if (user.role === Role.SUPERADMIN || user.role === Role.ADMIN) {
      // Un admin puede ver a un usuario concreto; sin él, la plataforma. El
      // parámetro se ignora para cualquier otro rol (nadie ve datos ajenos).
      if (userId && UUID_RE.test(userId)) {
        return this.reportsService.getSummaryForUser(userId);
      }
      return this.reportsService.getPlatformSummary();
    }
    return this.reportsService.getSummary(user.id, user.role);
  }
}
