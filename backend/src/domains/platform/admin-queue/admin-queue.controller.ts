import { Controller, Get, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { AdminQueueService } from './admin-queue.service';

@Controller('admin-queue')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminQueueController {
  constructor(private readonly queue: AdminQueueService) {}

  // GET /api/admin-queue — pendientes de revisión del equipo de administración
  @Get()
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  get(@CurrentUser() user: { id: string; role: Role }) {
    return this.queue.getQueue(user);
  }
}
