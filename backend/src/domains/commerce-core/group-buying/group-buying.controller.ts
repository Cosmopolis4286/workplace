import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { GroupBuyingService } from './group-buying.service';
import { GroupBuyingAccessService } from './group-buying-access.service';
import {
  GroupBuyingAccessGuard,
  RequireGroupBuyingEnabled,
  RequireGroupBuyingLevel,
} from './group-buying-access.guard';
import { RequestAccessDto } from './dto/access.dto';
import { CreateCampaignDto } from './dto/create-campaign.dto';
import { CreatePledgeDto } from './dto/create-pledge.dto';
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
@UseGuards(
  JwtAuthGuard,
  PermissionsGuard,
  CapabilityGuard,
  ModuleAccessGuard,
  GroupBuyingAccessGuard
)
@RequireModule('purchases')
@RequireCapability('HAS_COMMERCE')
@Controller('group-buying')
export class GroupBuyingController {
  constructor(
    private readonly groupBuyingService: GroupBuyingService,
    private readonly access: GroupBuyingAccessService,
    private readonly commerceResolver: CommerceResolverService
  ) {}

  // Estado del módulo y del acceso de MI comercio (no exige nivel: es lo que
  // la pantalla consulta para decidir si muestra campañas o la solicitud).
  @Get('access')
  @RequirePermission('purchases:view')
  async myAccess(@CurrentUser() user: any) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.access.getMine(commerceId);
  }

  @Post('access/request')
  @RequirePermission('purchases:view')
  async requestAccess(@CurrentUser() user: any, @Body() dto: RequestAccessDto) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.access.requestAccess(commerceId, dto.level, dto.note);
  }

  @Get('campaigns')
  @RequireGroupBuyingLevel('PARTICIPANT')
  @RequirePermission('purchases:view')
  async listOpen(@CurrentUser() user: any) {
    const commerceId = await this.commerceResolver
      .resolve(user.id)
      .catch(() => undefined);
    return this.groupBuyingService.listOpen({ userId: user.id, commerceId });
  }

  @Get('campaigns/mine')
  @RequireGroupBuyingLevel('PARTICIPANT')
  @RequirePermission('purchases:view')
  async listMine(@CurrentUser() user: any) {
    const commerceId = await this.commerceResolver
      .resolve(user.id)
      .catch(() => undefined);
    return this.groupBuyingService.listMine({ userId: user.id, commerceId });
  }

  @Get('campaigns/:id')
  @RequireGroupBuyingLevel('PARTICIPANT')
  @RequirePermission('purchases:view')
  async getCampaign(@Param('id') id: string, @CurrentUser() user: any) {
    const commerceId = await this.commerceResolver
      .resolve(user.id)
      .catch(() => undefined);
    return this.groupBuyingService.getCampaign(id, {
      userId: user.id,
      commerceId,
    });
  }

  @Post('campaigns')
  @RequireGroupBuyingLevel('ORGANIZER')
  @RequirePermission('purchases:create')
  async createCampaign(
    @CurrentUser() user: any,
    @Body() dto: CreateCampaignDto
  ) {
    return this.groupBuyingService.createCampaign(user.id, dto);
  }

  // Cerrar/cancelar/cumplir solo exigen módulo encendido: si a un organizador
  // le retiran el nivel, no puede quedar con campañas abiertas sin poder
  // resolverlas (la administración también puede cancelarlas).
  @Post('campaigns/:id/close')
  @RequireGroupBuyingEnabled()
  @RequirePermission('purchases:create')
  async close(@Param('id') id: string, @CurrentUser() user: any) {
    return this.groupBuyingService.close(id, user.id);
  }

  @Post('campaigns/:id/fulfill')
  @RequireGroupBuyingEnabled()
  @RequirePermission('purchases:create')
  async fulfill(@Param('id') id: string, @CurrentUser() user: any) {
    return this.groupBuyingService.fulfill(id, user.id);
  }

  @Post('campaigns/:id/cancel')
  @RequireGroupBuyingEnabled()
  @RequirePermission('purchases:create')
  async cancel(@Param('id') id: string, @CurrentUser() user: any) {
    return this.groupBuyingService.cancel(id, user.id);
  }

  @Post('campaigns/:id/pledges')
  @RequireGroupBuyingLevel('PARTICIPANT')
  @RequirePermission('purchases:create')
  async pledge(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Body() dto: CreatePledgeDto
  ) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.groupBuyingService.pledge(id, commerceId, dto);
  }

  @Delete('campaigns/:id/pledges')
  @RequireGroupBuyingEnabled()
  @RequirePermission('purchases:create')
  async cancelPledge(@Param('id') id: string, @CurrentUser() user: any) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.groupBuyingService.cancelPledge(id, commerceId);
  }
}
