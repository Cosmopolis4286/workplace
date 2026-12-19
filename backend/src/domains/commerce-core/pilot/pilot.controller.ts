import { Body, Controller, Get, Put, Query, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { PilotService } from './pilot.service';
import { PilotQueryDto, UpdatePilotTargetsDto } from './dto/pilot.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('admin/pilot')
export class PilotController {
  constructor(private readonly pilot: PilotService) {}

  @Get()
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  metrics(@Query() query: PilotQueryDto) {
    return this.pilot.metrics(query);
  }

  @Put('targets')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  setTargets(
    @CurrentUser() user: { id: string },
    @Body() dto: UpdatePilotTargetsDto
  ) {
    return this.pilot.setTargets(user.id, dto);
  }
}
