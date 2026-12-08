import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { GroupBuyingCampaignStatus, Role } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import {
  PLATFORM_SETTINGS_FACADE,
  type PlatformSettingsFacade,
} from '../../platform/platform-settings/platform-settings.facade';
import { GroupBuyingAccessService } from './group-buying-access.service';
import { GroupBuyingService } from './group-buying.service';
import {
  AdminCancelCampaignDto,
  SetAccessDto,
  SetModuleDto,
} from './dto/access.dto';

class PageQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

class AccessQuery extends PageQuery {
  @IsOptional()
  @IsIn(['pending', 'granted'])
  status?: 'pending' | 'granted';
}

class CampaignsQuery extends PageQuery {
  @IsOptional()
  @IsEnum(GroupBuyingCampaignStatus)
  status?: GroupBuyingCampaignStatus;
}

// Administración de Compra Agrupada: interruptor global, acceso por comercio
// y moderación de campañas. Solo ADMIN y SUPERADMIN; todo queda auditado.
@Controller('admin/group-buying')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.SUPERADMIN, Role.ADMIN)
export class GroupBuyingAdminController {
  constructor(
    @Inject(PLATFORM_SETTINGS_FACADE)
    private readonly settings: PlatformSettingsFacade,
    private readonly access: GroupBuyingAccessService,
    private readonly groupBuying: GroupBuyingService
  ) {}

  @Get('module')
  async moduleStatus() {
    return { enabled: await this.settings.isGroupBuyingEnabled() };
  }

  @Patch('module')
  setModule(@Body() dto: SetModuleDto, @CurrentUser() user: { id: string }) {
    return this.settings.setGroupBuyingEnabled(
      dto.enabled,
      user.id,
      dto.reason
    );
  }

  @Get('access')
  listAccess(@Query() q: AccessQuery) {
    return this.access.listAccess({
      status: q.status,
      search: q.search?.trim() || undefined,
      page: q.page ?? 1,
      limit: q.limit ?? 20,
    });
  }

  @Put('access/:commerceId')
  setAccess(
    @Param('commerceId', ParseUUIDPipe) commerceId: string,
    @Body() dto: SetAccessDto,
    @CurrentUser() user: { id: string }
  ) {
    return this.access.setAccess(commerceId, dto.level, user.id, dto.reason);
  }

  @Get('campaigns')
  listCampaigns(@Query() q: CampaignsQuery) {
    return this.groupBuying.adminList({
      status: q.status,
      search: q.search?.trim() || undefined,
      page: q.page ?? 1,
      limit: q.limit ?? 20,
    });
  }

  @Post('campaigns/:id/cancel')
  cancelCampaign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminCancelCampaignDto,
    @CurrentUser() user: { id: string }
  ) {
    return this.groupBuying.adminCancel(id, user.id, dto.reason);
  }
}
