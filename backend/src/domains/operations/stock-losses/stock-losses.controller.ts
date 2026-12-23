import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { StockLossesService } from './stock-losses.service';
import {
  CreateStockLossDto,
  LossesQueryDto,
  SetExpiryDto,
} from './dto/stock-loss.dto';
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

@UseGuards(
  JwtAuthGuard,
  PermissionsGuard,
  CapabilityGuard,
  ModuleAccessGuard,
  RateLimitGuard
)
@RequireModule('menu')
@RequireCapability('HAS_COMMERCE')
@Controller('stock-losses')
export class StockLossesController {
  constructor(private readonly losses: StockLossesService) {}

  @Get()
  @RequirePermission('inventory:view')
  list(@CurrentUser() user: { id: string }, @Query() q: LossesQueryDto) {
    return this.losses.list(user.id, q.month);
  }

  @Get('expiring')
  @RequirePermission('inventory:view')
  expiring(@CurrentUser() user: { id: string }) {
    return this.losses.expiring(user.id);
  }

  @Post()
  @RequirePermission('inventory:edit')
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 30,
    keyGenerator: (req) => `stock-loss:${(req as any).user?.id}`,
  })
  record(@CurrentUser() user: { id: string }, @Body() dto: CreateStockLossDto) {
    return this.losses.record(user.id, dto);
  }

  @Put('expiry/:productId')
  @RequirePermission('inventory:edit')
  setExpiry(
    @CurrentUser() user: { id: string },
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: SetExpiryDto
  ) {
    return this.losses.setExpiry(user.id, productId, dto.expiresAt);
  }
}
