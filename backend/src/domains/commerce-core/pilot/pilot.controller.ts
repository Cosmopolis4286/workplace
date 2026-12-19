import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { PilotService } from './pilot.service';
import { PilotQueryDto } from './dto/pilot.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('admin/pilot')
export class PilotController {
  constructor(private readonly pilot: PilotService) {}

  @Get()
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  metrics(@Query() query: PilotQueryDto) {
    return this.pilot.metrics(query);
  }
}
