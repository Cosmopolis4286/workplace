import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { PilotService } from './pilot.service';
import { PilotQueryDto, SearchGateEventDto } from './dto/pilot.dto';

/** Registro anónimo del tope de búsqueda: solo suma a un contador diario. */
@Controller('public/search-gate')
export class SearchGateController {
  constructor(private readonly pilot: PilotService) {}

  @Post()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  async record(@Body() dto: SearchGateEventDto) {
    await this.pilot.recordSearchGate(dto.kind);
    return { ok: true };
  }
}

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('admin/pilot')
export class PilotController {
  constructor(private readonly pilot: PilotService) {}

  @Get('search-gate')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  searchGate() {
    return this.pilot.searchGate();
  }

  @Get()
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  metrics(@Query() query: PilotQueryDto) {
    return this.pilot.metrics(query);
  }
}
