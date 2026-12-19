import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CapabilityGuard } from '../../../common/guards/capability.guard';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { RequireCapability } from '../../../common/decorators/require-capability.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { CounterSalesService } from './counter-sales.service';
import {
  CreateCounterSaleDto,
  ListCounterSalesDto,
} from './dto/counter-sale.dto';

@UseGuards(JwtAuthGuard, PermissionsGuard, CapabilityGuard)
@RequireCapability('HAS_COMMERCE')
@Controller('counter-sales')
export class CounterSalesController {
  constructor(private readonly sales: CounterSalesService) {}

  @Get()
  @RequirePermission('cash:view')
  async list(@CurrentUser() user: any, @Query() query: ListCounterSalesDto) {
    const commerceId = await this.sales.getCommerceId(user.id);
    return this.sales.listDay(commerceId, query);
  }

  @Post()
  @RequirePermission('cash:manage')
  async create(@CurrentUser() user: any, @Body() dto: CreateCounterSaleDto) {
    const commerceId = await this.sales.getCommerceId(user.id);
    return this.sales.create(commerceId, user.id, dto);
  }
}
