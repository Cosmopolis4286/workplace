import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import {
  RateLimit,
  RateLimitGuard,
} from '../../../common/guards/rate-limit.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { PromotersService } from './promoters.service';
import { PromoterActivityService } from './promoter-activity.service';
import {
  AdminActivityQueryDto,
  AppointPromoterDto,
  ConfirmPromoterLinkDto,
  CreatePromoterCommerceDto,
  RequestPromoterLinkDto,
  RevokePromoterLinkDto,
  SetPromoterStatusDto,
} from './dto/promoter.dto';

const byUser = (prefix: string) => (req: unknown) =>
  `${prefix}:${(req as any).user?.id}`;

@UseGuards(JwtAuthGuard, RolesGuard, RateLimitGuard)
@Controller('promoters')
export class PromotersController {
  constructor(
    private readonly promoters: PromotersService,
    private readonly activity: PromoterActivityService
  ) {}

  // ── Admin ────────────────────────────────────────────────────────────────

  @Get('admin/activity')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  adminActivity(@Query() query: AdminActivityQueryDto) {
    return this.activity.listForAdmin({
      promoterId: query.promoterId,
      locality: query.locality,
      page: query.page ? parseInt(query.page, 10) : 1,
    });
  }

  @Get('admin/sms-status')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  smsStatus() {
    return this.promoters.smsStatus();
  }

  @Post('admin/sms-test')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  @RateLimit({
    windowMs: 60_000 * 60,
    maxRequests: 3,
    keyGenerator: byUser('promoter:sms-test'),
  })
  sendTestSms(@CurrentUser() user: any) {
    return this.promoters.sendTestSms(user.id);
  }

  @Get('admin')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  listForAdmin() {
    return this.promoters.listForAdmin();
  }

  @Post('admin')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  appoint(@CurrentUser() user: any, @Body() dto: AppointPromoterDto) {
    return this.promoters.appoint(user.id, dto);
  }

  @Patch('admin/:id/status')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  setStatus(
    @CurrentUser() user: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetPromoterStatusDto
  ) {
    return this.promoters.setStatus(user.id, id, dto.status);
  }

  // ── Dueño del comercio ───────────────────────────────────────────────────

  @Get('mine')
  listForOwner(@CurrentUser() user: any) {
    return this.promoters.listForOwner(user.id);
  }

  /** Qué promotor dio de alta cada comercio del dueño. */
  @Get('mine/registered-by')
  registeredBy(@CurrentUser() user: any) {
    return this.promoters.registeredByForOwner(user.id);
  }

  /** Lo que los promotores hicieron en el negocio del dueño. */
  @Get('mine/activity')
  listActivity(@CurrentUser() user: any) {
    return this.activity.list(user.id);
  }

  @Post('mine/activity/:auditId/revert')
  @RateLimit({
    windowMs: 60_000 * 10,
    maxRequests: 30,
    keyGenerator: byUser('promoter:revert'),
  })
  revertActivity(
    @CurrentUser() user: any,
    @Param('auditId', ParseUUIDPipe) auditId: string
  ) {
    return this.activity.revert(user.id, auditId);
  }

  @Post('mine/:id/accept')
  acceptInApp(
    @CurrentUser() user: any,
    @Param('id', ParseUUIDPipe) id: string
  ) {
    return this.promoters.acceptInApp(user.id, id);
  }

  // ── Promotor ─────────────────────────────────────────────────────────────

  @Get('me')
  me(@CurrentUser() user: any) {
    return this.promoters.me(user.id);
  }

  @Get('links')
  listLinks(@CurrentUser() user: any) {
    return this.promoters.listLinks(user.id);
  }

  @Post('commerces')
  @RateLimit({
    windowMs: 60_000 * 60,
    maxRequests: 15,
    keyGenerator: byUser('promoter:create'),
  })
  createCommerce(
    @CurrentUser() user: any,
    @Body() dto: CreatePromoterCommerceDto
  ) {
    return this.promoters.createCommerce(user.id, dto);
  }

  @Post('links')
  @RateLimit({
    windowMs: 60_000 * 60,
    maxRequests: 30,
    keyGenerator: byUser('promoter:link'),
  })
  requestLink(@CurrentUser() user: any, @Body() dto: RequestPromoterLinkDto) {
    return this.promoters.requestLink(user.id, dto);
  }

  @Post('links/:id/resend')
  resendCode(@CurrentUser() user: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.promoters.resendCode(user.id, id);
  }

  @Post('links/:id/confirm')
  @RateLimit({
    windowMs: 60_000 * 15,
    maxRequests: 20,
    keyGenerator: byUser('promoter:confirm'),
  })
  confirm(
    @CurrentUser() user: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmPromoterLinkDto
  ) {
    return this.promoters.confirmWithCode(user.id, id, dto.code);
  }

  /** Revocar: lo puede hacer el dueño, el propio promotor o un admin. */
  @Delete('links/:id')
  revoke(
    @CurrentUser() user: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RevokePromoterLinkDto
  ) {
    return this.promoters.revoke(user, id, dto?.reason);
  }
}
