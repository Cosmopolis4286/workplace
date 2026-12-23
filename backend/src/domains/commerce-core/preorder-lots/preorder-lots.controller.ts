import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { IsDateString } from 'class-validator';
import { PreorderLotsService } from './preorder-lots.service';
import {
  AdjustOrderDto,
  CancelLotDto,
  CreateClaimDto,
  CreateLotDto,
  GuestReserveDto,
  DepositDto,
  ReadingDto,
  ReserveDto,
  ResolveClaimDto,
} from './dto/preorder-lot.dto';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CapabilityGuard } from '../../../common/guards/capability.guard';
import { ModuleAccessGuard } from '../../../common/guards/module-access.guard';
import {
  RateLimit,
  RateLimitGuard,
} from '../../../common/guards/rate-limit.guard';
import { RequireModule } from '../../../common/decorators/require-module.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { RequireCapability } from '../../../common/decorators/require-capability.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';

class RescheduleDto {
  @IsDateString()
  deliveryAt: string;
}

const writeLimit = (name: string) =>
  RateLimit({
    windowMs: 60_000,
    maxRequests: 30,
    keyGenerator: (req) => `preorder:${name}:${(req as any).user?.id}`,
  });

// Quien compra puede ser cualquier usuario con sesión: reservar no mueve
// dinero (el adelanto se paga directo al organizador, fuera de la plataforma).
// Organizar un lote exige comercio y el módulo de compras habilitado por la
// administración, igual que Compra Agrupada.
@UseGuards(JwtAuthGuard, RateLimitGuard)
@Controller('preorder-lots')
export class PreorderLotsController {
  constructor(private readonly lots: PreorderLotsService) {}

  // ── Comprador ──────────────────────────────────────────────────────────────

  @Get()
  listOpen(@CurrentUser() user: any) {
    return this.lots.listOpen(user.id);
  }

  @Get('my-orders')
  myOrders(@CurrentUser() user: any) {
    return this.lots.listMyOrders(user.id);
  }

  @Get(':id')
  detail(@CurrentUser() user: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.lots.getLot(id, user.id);
  }

  @Post(':id/reserve')
  @writeLimit('reserve')
  reserve(
    @CurrentUser() user: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReserveDto
  ) {
    return this.lots.reserve(user.id, id, dto);
  }

  @Post('orders/:orderId/cancel')
  @writeLimit('cancel-order')
  cancelOrder(
    @CurrentUser() user: any,
    @Param('orderId', ParseUUIDPipe) orderId: string
  ) {
    return this.lots.cancelOrder(user.id, orderId);
  }

  @Post('orders/:orderId/claims')
  @writeLimit('claim')
  claim(
    @CurrentUser() user: any,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: CreateClaimDto
  ) {
    return this.lots.createClaim(user.id, orderId, dto);
  }
}

@UseGuards(
  JwtAuthGuard,
  RateLimitGuard,
  PermissionsGuard,
  CapabilityGuard,
  ModuleAccessGuard
)
@RequireModule('purchases')
@RequireCapability('HAS_COMMERCE')
@RequirePermission('purchases:create')
@Controller('preorder-lots/manage')
export class PreorderLotsManageController {
  constructor(private readonly lots: PreorderLotsService) {}

  @Get('mine')
  @RequirePermission('purchases:view')
  mine(@CurrentUser() user: any) {
    return this.lots.listMine(user.id);
  }

  @Post()
  @writeLimit('create')
  create(@CurrentUser() user: any, @Body() dto: CreateLotDto) {
    return this.lots.createLot(user.id, dto);
  }

  @Post(':id/confirm')
  confirm(@CurrentUser() user: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.lots.confirmLot(user.id, id);
  }

  @Post(':id/cancel')
  cancel(
    @CurrentUser() user: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelLotDto
  ) {
    return this.lots.cancelLot(user.id, id, dto.reason);
  }

  @Post(':id/depart')
  depart(@CurrentUser() user: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.lots.depart(user.id, id);
  }

  @Post(':id/arrive')
  arrive(@CurrentUser() user: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.lots.arrive(user.id, id);
  }

  @Post(':id/deliver')
  deliver(@CurrentUser() user: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.lots.deliver(user.id, id);
  }

  @Put(':id/delivery-date')
  reschedule(
    @CurrentUser() user: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RescheduleDto
  ) {
    return this.lots.reschedule(user.id, id, new Date(dto.deliveryAt));
  }

  @Post(':id/readings')
  reading(
    @CurrentUser() user: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReadingDto
  ) {
    return this.lots.addReading(user.id, id, dto);
  }

  @Put('orders/:orderId/adjust')
  adjust(
    @CurrentUser() user: any,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: AdjustOrderDto
  ) {
    return this.lots.adjustOrder(user.id, orderId, dto);
  }

  @Put('orders/:orderId/deposit')
  deposit(
    @CurrentUser() user: any,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: DepositDto
  ) {
    return this.lots.setDeposit(user.id, orderId, dto.confirmed);
  }

  @Put('claims/:claimId')
  resolveClaim(
    @CurrentUser() user: any,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() dto: ResolveClaimDto
  ) {
    return this.lots.resolveClaim(user.id, claimId, dto);
  }
}

// Rutas públicas (sin sesión): quien recibe el enlace de un lote lo ve y reserva
// con nombre y teléfono. El enlace secreto de la reserva es el único
// «credencial»; se limita por IP para frenar el sondeo y el spam de reservas.
@UseGuards(RateLimitGuard)
@Controller('public/lots')
export class PublicPreorderLotsController {
  constructor(private readonly lots: PreorderLotsService) {}

  @Get('orders/:token')
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 30,
    keyGenerator: (req) => `lot-guest:view:${req.ip}`,
  })
  order(@Param('token') token: string) {
    return this.lots.getGuestOrder(token);
  }

  @Post('orders/:token/cancel')
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 10,
    keyGenerator: (req) => `lot-guest:cancel:${req.ip}`,
  })
  cancel(@Param('token') token: string) {
    return this.lots.cancelGuestOrder(token);
  }

  @Get(':id')
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 60,
    keyGenerator: (req) => `lot-guest:lot:${req.ip}`,
  })
  lot(@Param('id', ParseUUIDPipe) id: string) {
    return this.lots.getPublicLot(id);
  }

  @Post(':id/reserve')
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 6,
    keyGenerator: (req) => `lot-guest:reserve:${req.ip}`,
  })
  reserve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GuestReserveDto
  ) {
    return this.lots.reserveAsGuest(id, dto);
  }
}
