import { EmailVerifiedGuard } from '../../../common/guards/email-verified.guard';
import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { DeliveryService } from './delivery.service';
import { DriverSettlementsService } from './driver-settlements.service';
import { RequireKycOperation } from '../../../common/decorators/require-kyc-operation.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { ModuleAccessGuard } from '../../../common/guards/module-access.guard';
import { KycApprovedGuard } from '../../../common/guards/kyc-approved.guard';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { RequireModule } from '../../../common/decorators/require-module.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { CreateDriverDto } from './dto/create-driver.dto';
import { UpdateDriverDto } from './dto/update-driver.dto';
import { CreateDeliveryDto } from './dto/create-delivery.dto';
import { UpdateDeliveryDto } from './dto/update-delivery.dto';
import { QueryDeliveriesDto } from './dto/query-delivery.dto';
import { DeliveryStatus, DriverStatus } from '@prisma/client';
import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

class UpdateDeliveryStatusDto {
  @IsEnum(DeliveryStatus)
  status: DeliveryStatus;
}

class UpdateDriverStatusDto {
  @IsEnum(DriverStatus)
  status: DriverStatus;
}

class CreateFromCatalogOrderDto {
  @IsOptional()
  @IsString()
  @IsUUID()
  driverId?: string;
}

class CreateSettlementDto {
  @IsUUID()
  driverId: string;

  // Lo que se movió de verdad, con el signo de lo esperado: positivo = el
  // repartidor entregó efectivo; negativo = el comercio le pagó.
  @IsNumber({ maxDecimalPlaces: 2 })
  cashReceived: number;

  // Lo que la pantalla mostraba como esperado (neto, con signo): si cambió, se rechaza.
  @IsNumber({ maxDecimalPlaces: 2 })
  expectedNet: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

class AssignDriverDto {
  @IsString()
  driverId: string;
}

@Controller('delivery')
@UseGuards(JwtAuthGuard, PermissionsGuard, ModuleAccessGuard)
@RequireModule('delivery')
export class DeliveryController {
  constructor(
    private readonly deliveryService: DeliveryService,
    private readonly settlements: DriverSettlementsService
  ) {}

  // ─── Stats ────────────────────────────────────────────────────────────────

  @Get('stats')
  @RequirePermission('delivery:view')
  getStats(@CurrentUser() user: { id: string }) {
    return this.deliveryService.getStats(user.id);
  }

  // ─── Drivers ──────────────────────────────────────────────────────────────

  @Get('drivers')
  @RequirePermission('delivery:view')
  findAllDrivers(@CurrentUser() user: { id: string }) {
    return this.deliveryService.findAllDrivers(user.id);
  }

  @Post('drivers')
  @RequirePermission('delivery:manage_drivers')
  createDriver(
    @CurrentUser() user: { id: string },
    @Body() dto: CreateDriverDto
  ) {
    return this.deliveryService.createDriver(user.id, dto);
  }

  @Put('drivers/:id')
  @RequirePermission('delivery:manage_drivers')
  updateDriver(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() dto: UpdateDriverDto
  ) {
    return this.deliveryService.updateDriver(user.id, id, dto);
  }

  @Patch('drivers/:id/status')
  @RequirePermission('delivery:manage_drivers')
  updateDriverStatus(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() dto: UpdateDriverStatusDto
  ) {
    return this.deliveryService.updateDriverStatus(user.id, id, dto.status);
  }

  @Delete('drivers/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('delivery:manage_drivers')
  removeDriver(@CurrentUser() user: { id: string }, @Param('id') id: string) {
    return this.deliveryService.removeDriver(user.id, id);
  }

  // ─── Rendición de cuentas del repartidor ──────────────────────────────────
  // (rutas fijas antes de ':id' para que no las capture)

  @Get('settlements/pending')
  @RequirePermission('delivery:manage_drivers')
  pendingSettlements(@CurrentUser() user: { id: string }) {
    return this.settlements.pending(user.id);
  }

  @Get('settlements')
  @RequirePermission('delivery:manage_drivers')
  settlementHistory(
    @CurrentUser() user: { id: string },
    @Query('driverId') driverId?: string
  ) {
    return this.settlements.history(user.id, driverId);
  }

  @Post('settlements')
  @RequirePermission('delivery:manage_drivers')
  createSettlement(
    @CurrentUser() user: { id: string },
    @Body() dto: CreateSettlementDto
  ) {
    return this.settlements.create(user.id, dto);
  }

  // ─── Deliveries ───────────────────────────────────────────────────────────

  @Get()
  @RequirePermission('delivery:view')
  findAll(
    @CurrentUser() user: { id: string },
    @Query() query: QueryDeliveriesDto
  ) {
    return this.deliveryService.findAllDeliveries(user.id, query);
  }

  @Get(':id')
  @RequirePermission('delivery:view')
  findOne(@CurrentUser() user: { id: string }, @Param('id') id: string) {
    return this.deliveryService.findOneDelivery(user.id, id);
  }

  @Post()
  @RequireKycOperation('delivery.create')
  @UseGuards(EmailVerifiedGuard, KycApprovedGuard)
  @RequirePermission('delivery:create')
  create(@CurrentUser() user: { id: string }, @Body() dto: CreateDeliveryDto) {
    return this.deliveryService.createDelivery(user.id, dto);
  }

  // Genera la entrega de un pedido del catálogo con entrega a domicilio.
  @Post('from-catalog-order/:orderId')
  @RequireKycOperation('delivery.create')
  @UseGuards(EmailVerifiedGuard, KycApprovedGuard)
  @RequirePermission('delivery:create')
  createFromCatalogOrder(
    @CurrentUser() user: { id: string },
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: CreateFromCatalogOrderDto
  ) {
    return this.deliveryService.createFromCatalogOrder(
      user.id,
      orderId,
      dto.driverId
    );
  }

  @Put(':id')
  @RequirePermission('delivery:edit')
  update(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() dto: UpdateDeliveryDto
  ) {
    return this.deliveryService.updateDelivery(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('delivery:edit')
  remove(@CurrentUser() user: { id: string }, @Param('id') id: string) {
    return this.deliveryService.removeDelivery(user.id, id);
  }

  @Patch(':id/status')
  @RequirePermission('delivery:edit')
  updateStatus(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() dto: UpdateDeliveryStatusDto
  ) {
    return this.deliveryService.updateDeliveryStatus(user.id, id, dto.status);
  }

  @Patch(':id/assign')
  @RequirePermission('delivery:manage_drivers')
  assignDriver(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() dto: AssignDriverDto
  ) {
    return this.deliveryService.assignDriver(user.id, id, dto.driverId);
  }
}
