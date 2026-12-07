import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ExternalWebhookStatus, Role } from '@prisma/client';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { PaymentsService } from './payments.service';

@Controller('payments/admin/webhook-events')
@UseGuards(JwtAuthGuard, PermissionsGuard, RolesGuard)
export class WebhookEventsAdminController {
  constructor(private readonly payments: PaymentsService) {}

  // GET /api/payments/admin/webhook-events?status=FAILED — solo lectura: qué
  // eventos de proveedores de pago no se pudieron procesar y por qué.
  @Get()
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  @RequirePermission('billing_admin:view')
  list(@Query('status') status?: string) {
    const valid = Object.values(ExternalWebhookStatus) as string[];
    return this.payments.listWebhookEvents(
      status && valid.includes(status)
        ? (status as ExternalWebhookStatus)
        : 'FAILED'
    );
  }
}
