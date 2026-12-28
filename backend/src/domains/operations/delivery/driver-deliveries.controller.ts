import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { DriverSettlementsService } from './driver-settlements.service';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import {
  RateLimit,
  RateLimitGuard,
} from '../../../common/guards/rate-limit.guard';
import { DeliveryService } from './delivery.service';
import { DriverUpdateStatusDto } from './dto/driver-update-status.dto';

// La "app del repartidor": sin el módulo/permisos de delivery del comercio
// (el repartidor es un usuario aparte). La autorización es ser el repartidor
// asignado a la entrega (DeliveryService.driverUpdateStatus).
@Controller('delivery')
@UseGuards(JwtAuthGuard, RateLimitGuard)
export class DriverDeliveriesController {
  constructor(
    private readonly deliveries: DeliveryService,
    private readonly settlements: DriverSettlementsService
  ) {}

  // Efectivo que el repartidor lleva encima sin rendir.
  @Get('driver/cash-summary')
  cashSummary(@CurrentUser() user: { id: string }) {
    return this.settlements.driverSummary(user.id);
  }

  // Entregas de mi comercio que nadie ha tomado.
  @Get('driver/available')
  available(@CurrentUser() user: { id: string }) {
    return this.deliveries.listClaimable(user.id);
  }

  @Post('driver/:id/claim')
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 20,
    keyGenerator: (req) => `delivery:driver:claim:${(req as any).user?.id}`,
  })
  claim(@CurrentUser() user: { id: string }, @Param('id') id: string) {
    return this.deliveries.claimDelivery(user.id, id);
  }

  @Post('driver/:id/status')
  @RateLimit({
    // El código de entrega es de 4 dígitos: sin tope por entrega un repartidor
    // podía probarlos todos. Un uso legítimo son ~4 llamadas por entrega.
    windowMs: 10 * 60_000,
    maxRequests: 12,
    keyGenerator: (req) =>
      `delivery:driver:status:${(req as any).user?.id}:${(req as any).params?.id}`,
  })
  updateStatus(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() dto: DriverUpdateStatusDto
  ) {
    return this.deliveries.driverUpdateStatus(user.id, id, dto);
  }
}
