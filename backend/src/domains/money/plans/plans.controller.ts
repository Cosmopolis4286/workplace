import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Inject,
} from '@nestjs/common';
import { PlansService } from './plans.service';
import { PlanLimitsService } from './plan-limits.service';
import { ModuleRequestsService } from './module-requests.service';
import { RequestModuleDto } from './dto/request-module.dto';
import { Throttle } from '@nestjs/throttler';
import {
  SYSTEM_MODULES_FACADE,
  SystemModulesFacade,
} from '../../platform/system-modules/system-modules.facade';
import { CreatePlanDto } from './dto/create-plan.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';
import { AssignSubscriptionDto } from './dto/assign-subscription.dto';
import {
  ActivateTrialDto,
  RejectSubscriptionDto,
  SelfSubscribeDto,
} from './dto/self-subscribe.dto';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../../common/guards/optional-jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Role, SubscriptionStatus } from '@prisma/client';

@Controller('plans')
export class PlansController {
  constructor(
    private readonly plansService: PlansService,
    private readonly planLimitsService: PlanLimitsService,
    private readonly moduleRequests: ModuleRequestsService,
    @Inject(SYSTEM_MODULES_FACADE)
    private readonly systemModulesService: SystemModulesFacade
  ) {}

  // ─── Public — no auth required ────────────────────────────────────────────

  /** Catálogo unificado de módulos (key + label), fuente única para frontend */
  @Get('modules/catalog')
  @UseGuards(JwtAuthGuard)
  getModuleCatalog() {
    return this.systemModulesService.listAll();
  }

  @Get('public')
  @UseGuards(OptionalJwtAuthGuard)
  getPublicPlans(
    @CurrentUser() user: any,
    @Query('categoryId') categoryId?: string
  ) {
    return this.plansService.getPublicPlans(
      user?.id,
      user?.role,
      categoryId ?? user?.categoryId
    );
  }

  // ─── Authenticated user endpoints ────────────────────────────────────────

  /** Módulos que le faltan al usuario (plan o rubro) y si ya los pidió. */
  @Get('locked-modules')
  @UseGuards(JwtAuthGuard)
  getLockedModules(@CurrentUser() user: any) {
    return this.moduleRequests.listLocked(user.id);
  }

  /** Pide a los admins que activen un módulo que el plan o el rubro no incluyen. */
  @Post('module-requests')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  requestModule(@CurrentUser() user: any, @Body() dto: RequestModuleDto) {
    return this.moduleRequests.request(user.id, dto.module);
  }

  @Get('my-subscription')
  @UseGuards(JwtAuthGuard)
  getMySubscription(@CurrentUser() user: any) {
    return this.plansService.getMySubscription(user.id);
  }

  @Get('usage')
  @UseGuards(JwtAuthGuard)
  async getUsage(@CurrentUser() user: any) {
    const commerce = await this.planLimitsService['prisma'].commerce.findUnique(
      {
        where: { userId: user.id },
        select: { id: true },
      }
    );
    // Sin Commerce (p.ej. FREELANCER): igual calculamos `limits` —
    // effectiveModules no depende de tener un comercio — solo se omiten
    // los contadores de uso (products/employees/branches/orders).
    if (!commerce) {
      const limits = await this.planLimitsService.getPlanLimits(user.id);
      return { limits, usage: null };
    }
    return this.planLimitsService.getUsage(user.id, commerce.id);
  }

  @Post('self-subscribe')
  @UseGuards(JwtAuthGuard)
  selfSubscribe(
    @Body() dto: SelfSubscribeDto,
    @CurrentUser() user: { id: string; role: string }
  ) {
    return this.plansService.selfSubscribe(user.id, dto);
  }

  @Delete('scheduled-change')
  @UseGuards(JwtAuthGuard)
  cancelScheduledChange(@CurrentUser() user: { id: string }) {
    return this.plansService.cancelScheduledChange(user.id);
  }

  // Prueba gratuita de 7 días, autoservicio y activable en cualquier momento
  // desde un plan gratuito — una sola vez por cuenta (ver
  // PlansService.activateTrial).
  @Post('trial/activate')
  @UseGuards(JwtAuthGuard)
  activateTrial(
    @Body() dto: ActivateTrialDto,
    @CurrentUser() user: { id: string }
  ) {
    return this.plansService.activateTrial(user.id, dto.planId);
  }

  // ─── Admin endpoints ──────────────────────────────────────────────────────

  @Get('stats')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  getStats() {
    return this.plansService.getStats();
  }

  @Get('subscriptions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  findAllSubscriptions(
    @Query('status') status?: SubscriptionStatus,
    @Query('planId') planId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string
  ) {
    return this.plansService.findAllSubscriptions({
      status,
      planId,
      page: page ? parseInt(page) : 1,
      limit: limit ? parseInt(limit) : 20,
    });
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  findAll(@Query('includeInactive') includeInactive?: string) {
    return this.plansService.findAllPlans(includeInactive === 'true');
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  findOne(@Param('id') id: string) {
    return this.plansService.findPlanById(id);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPERADMIN)
  create(@Body() dto: CreatePlanDto) {
    return this.plansService.createPlan(dto);
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPERADMIN)
  update(@Param('id') id: string, @Body() dto: UpdatePlanDto) {
    return this.plansService.updatePlan(id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPERADMIN)
  remove(@Param('id') id: string) {
    return this.plansService.deletePlan(id);
  }

  @Post('subscriptions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  assignSubscription(
    @Body() dto: AssignSubscriptionDto,
    @CurrentUser() user: any
  ) {
    return this.plansService.assignSubscription(dto, user.id);
  }

  @Delete('subscriptions/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  cancelSubscription(@Param('id') id: string) {
    return this.plansService.cancelSubscription(id);
  }

  @Patch('subscriptions/:id/approve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  approveSubscription(@Param('id') id: string, @CurrentUser() user: any) {
    return this.plansService.approveSubscription(id, user.id);
  }

  @Patch('subscriptions/:id/reject')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  rejectSubscription(
    @Param('id') id: string,
    @Body() dto: RejectSubscriptionDto,
    @CurrentUser() user: any
  ) {
    return this.plansService.rejectSubscription(id, user.id, dto?.reason);
  }
}
