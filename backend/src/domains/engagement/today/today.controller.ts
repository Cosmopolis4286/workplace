import { Controller, Get, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { TodayService } from './today.service';

@Controller('today')
@UseGuards(JwtAuthGuard)
export class TodayController {
  constructor(private readonly today: TodayService) {}

  // GET /api/today — qué espera una acción del usuario (vendedores)
  @Get()
  get(@CurrentUser() user: { id: string; role: Role }) {
    return this.today.getToday(user);
  }
}
