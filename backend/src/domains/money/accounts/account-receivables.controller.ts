import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AccountReceivablesService } from './account-receivables.service';
import { CreateReceivableDto } from './dto/create-receivable.dto';
import { QueryAccountsDto } from './dto/query-accounts.dto';
import {
  CreateReceivablePaymentDto,
  MarkReceivablePaidDto,
  UpdateCreditLimitDto,
} from './dto/receivable-payment.dto';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CapabilityGuard } from '../../../common/guards/capability.guard';
import { ModuleAccessGuard } from '../../../common/guards/module-access.guard';
import { RequireModule } from '../../../common/decorators/require-module.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { RequireCapability } from '../../../common/decorators/require-capability.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { CommerceResolverService } from '../../../common/commerce-resolver/commerce-resolver.service';

// El plan/rubro también se valida en la API, no solo en el sidebar.
@UseGuards(JwtAuthGuard, PermissionsGuard, CapabilityGuard, ModuleAccessGuard)
@RequireModule('accounts')
@RequireCapability('HAS_COMMERCE')
@Controller('accounts/receivables')
export class AccountReceivablesController {
  constructor(
    private readonly receivablesService: AccountReceivablesService,
    private readonly commerceResolver: CommerceResolverService
  ) {}

  @Get()
  @RequirePermission('accounts:view')
  async findAll(@CurrentUser() user: any, @Query() query: QueryAccountsDto) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.receivablesService.findAll(commerceId, query);
  }

  // Rutas fijas antes de ':id'.
  @Get('by-customer')
  @RequirePermission('accounts:view')
  async ledgerByCustomer(@CurrentUser() user: any) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.receivablesService.ledgerByCustomer(commerceId);
  }

  @Get('customers/:customerId')
  @RequirePermission('accounts:view')
  async customerLedger(
    @Param('customerId') customerId: string,
    @CurrentUser() user: any
  ) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.receivablesService.customerLedger(commerceId, customerId);
  }

  // Registra que el comercio le recordó el fiado al cliente.
  @Post('customers/:customerId/reminded')
  @RequirePermission('accounts:edit')
  async markReminded(
    @Param('customerId') customerId: string,
    @CurrentUser() user: any
  ) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.receivablesService.markCustomerReminded(commerceId, customerId);
  }

  @Patch('customers/:customerId/credit-limit')
  @RequirePermission('accounts:edit')
  async updateCreditLimit(
    @Param('customerId') customerId: string,
    @CurrentUser() user: any,
    @Body() dto: UpdateCreditLimitDto
  ) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.receivablesService.updateCreditLimit(
      commerceId,
      customerId,
      dto.creditLimitUsd ?? null
    );
  }

  @Get(':id')
  @RequirePermission('accounts:view')
  async findOne(@Param('id') id: string, @CurrentUser() user: any) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.receivablesService.findOne(id, commerceId);
  }

  @Get(':id/replacement-risk')
  @RequirePermission('accounts:view')
  async getReplacementRisk(@Param('id') id: string, @CurrentUser() user: any) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.receivablesService.getReplacementRisk(id, commerceId);
  }

  @Post()
  @RequirePermission('accounts:create')
  async create(@CurrentUser() user: any, @Body() dto: CreateReceivableDto) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.receivablesService.create(commerceId, user.id, dto);
  }

  @Post(':id/payments')
  @RequirePermission('accounts:edit')
  async addPayment(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Body() dto: CreateReceivablePaymentDto
  ) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.receivablesService.addPayment(id, commerceId, user.id, dto);
  }

  @Patch(':id/paid')
  @RequirePermission('accounts:edit')
  async markAsPaid(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Body() dto: MarkReceivablePaidDto
  ) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.receivablesService.markAsPaid(id, commerceId, user.id, dto);
  }

  @Delete(':id')
  @RequirePermission('accounts:delete')
  async remove(@Param('id') id: string, @CurrentUser() user: any) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.receivablesService.remove(id, commerceId);
  }
}
