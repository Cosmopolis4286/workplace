import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  NotFoundException,
  HttpCode,
  ParseUUIDPipe,
} from '@nestjs/common';
import { JobsService, type JobQuery } from './jobs.service';
import {
  CreateApplicationDto,
  CreateJobAlertDto,
  CreateJobCategoryDto,
  CreateJobDto,
  UpdateApplicationStatusDto,
  UpdateJobCategoryDto,
  UpdateJobDto,
} from './dto/job.dto';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RequireKycOperation } from '../../../common/decorators/require-kyc-operation.decorator';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { ModuleAccessGuard } from '../../../common/guards/module-access.guard';
import { RequireModule } from '../../../common/decorators/require-module.decorator';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { KycApprovedGuard } from '../../../common/guards/kyc-approved.guard';
import { CategoryScopeGuard } from '../../../common/guards/category-scope.guard';
import { OptionalJwtAuthGuard } from '../../../common/guards/optional-jwt-auth.guard';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { RequireCategoryScope } from '../../../common/decorators/require-category-scope.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RateLimit } from '../../../common/guards/rate-limit.guard';
import { assertGuestPage } from '../../../common/utils/guest-limits.util';
import { Role } from '@prisma/client';

@Controller('jobs')
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  // ─── Categories (Public) ──────────────────────────────────────────────────────

  // scoped=true: usado por el selector del formulario "Nueva Vacante", no
  // por la búsqueda pública de empleos — ver JobsService.getCategories().
  @Get('categories')
  @UseGuards(OptionalJwtAuthGuard)
  async getCategories(
    @CurrentUser() user?: { id: string; role: Role },
    @Query('scoped') scoped?: string
  ) {
    return {
      data: await this.jobsService.getCategories(user, scoped === 'true'),
    };
  }

  // ─── Categories (Admin CRUD) ──────────────────────────────────────────────────

  @Get('admin/categories')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  async getAdminCategories() {
    return { data: await this.jobsService.getAdminCategories() };
  }

  @Post('admin/categories')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  async createCategory(@Body() dto: CreateJobCategoryDto) {
    return { data: await this.jobsService.createCategory(dto) };
  }

  @Patch('admin/categories/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  async updateCategory(
    @Param('id') id: string,
    @Body() dto: UpdateJobCategoryDto
  ) {
    return { data: await this.jobsService.updateCategory(id, dto) };
  }

  @Delete('admin/categories/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  async deleteCategory(@Param('id') id: string) {
    await this.jobsService.deleteCategory(id);
    return { success: true };
  }

  // ─── Catalog (Public) ───────────────────────────────────────────────────────

  // Público: sin sesión se limita la profundidad de páginas y el ritmo (por IP).
  @Get('catalog')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @UseGuards(OptionalJwtAuthGuard)
  async getCatalog(
    @Query() query: JobQuery,
    @CurrentUser() user?: { id: string }
  ) {
    assertGuestPage(user, query.page);
    return this.jobsService.getCatalogJobs(query);
  }

  @Get('catalog/stats')
  async getCatalogStats() {
    return { data: await this.jobsService.getCatalogStats() };
  }

  @Get('catalog/tags')
  async getCatalogTags(@Query('q') q?: string) {
    return { data: await this.jobsService.getPopularTags(q) };
  }

  // ─── Single Job (Public) ──────────────────────────────────────────────────────

  @Get(':id')
  async getJob(@Param('id') id: string) {
    const job = await this.jobsService.getJobById(id);
    if (!job) throw new NotFoundException('Empleo no encontrado');
    return { data: job };
  }

  // ─── Alertas de empleo («avísame cuando haya») ────────────────────────────────
  // Dos segmentos (alerts/mine, alerts/:id) para no chocar con `:id`; cada
  // persona solo ve y borra las suyas.

  @UseGuards(JwtAuthGuard)
  @Get('alerts/mine')
  listAlerts(@CurrentUser() user: { id: string }) {
    return this.jobsService.listAlerts(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('alerts')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  createAlert(
    @Body() dto: CreateJobAlertDto,
    @CurrentUser() user: { id: string }
  ) {
    return this.jobsService.createAlert(user.id, dto.query);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('alerts/:id')
  @HttpCode(204)
  async deleteAlert(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: { id: string }
  ) {
    await this.jobsService.deleteAlert(user.id, id);
  }

  // ─── My Jobs (Authenticated) ──────────────────────────────────────────────────

  @UseGuards(JwtAuthGuard)
  @Get('mine/all')
  async getMyJobs(@CurrentUser() user: { id: string }) {
    return { data: await this.jobsService.getMyJobs(user.id) };
  }

  @UseGuards(JwtAuthGuard)
  @Get('mine/stats')
  async getMyJobsStats(@CurrentUser() user: { id: string }) {
    return await this.jobsService.getMyJobsStats(user.id);
  }

  // ─── CRUD (Authenticated) ───────────────────────────────────────────────────────

  @UseGuards(
    JwtAuthGuard,
    PermissionsGuard,
    KycApprovedGuard,
    CategoryScopeGuard,
    ModuleAccessGuard
  )
  @RequireKycOperation('job.publish')
  @RequireModule('jobs')
  @RequirePermission('jobs:create')
  @RequireCategoryScope({ model: 'jobCategory', bodyField: 'categoryId' })
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 10,
    keyGenerator: (req) => `jobs:create:${(req as any).user?.id}`,
  })
  @Post()
  async createJob(
    @Body() dto: CreateJobDto,
    @CurrentUser() user: { id: string }
  ) {
    return { data: await this.jobsService.createJob(user.id, dto) };
  }

  @UseGuards(
    JwtAuthGuard,
    PermissionsGuard,
    CategoryScopeGuard,
    ModuleAccessGuard
  )
  @RequireModule('jobs')
  @RequirePermission('jobs:edit')
  @RequireCategoryScope({ model: 'jobCategory', bodyField: 'categoryId' })
  @Patch(':id')
  async updateJob(
    @Param('id') id: string,
    @Body() dto: UpdateJobDto,
    @CurrentUser() user: { id: string }
  ) {
    return { data: await this.jobsService.updateJob(id, user.id, dto) };
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard, ModuleAccessGuard)
  @RequireModule('jobs')
  @RequirePermission('jobs:delete')
  @Delete(':id')
  async deleteJob(
    @Param('id') id: string,
    @CurrentUser() user: { id: string }
  ) {
    await this.jobsService.deleteJob(id, user.id);
    return { success: true };
  }

  // ─── Applications (Authenticated) ───────────────────────────────────────────────

  @UseGuards(JwtAuthGuard, PermissionsGuard, KycApprovedGuard)
  @RequireKycOperation('job.apply')
  @RequirePermission('jobs:view')
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 20,
    keyGenerator: (req) => `jobs:apply:${(req as any).user?.id}`,
  })
  @Post('applications')
  async createApplication(
    @Body() dto: CreateApplicationDto,
    @CurrentUser() user: { id: string }
  ) {
    return { data: await this.jobsService.createApplication(user.id, dto) };
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermission('jobs:view')
  @Get('applications/mine')
  async getMyApplications(@CurrentUser() user: { id: string }) {
    return { data: await this.jobsService.getMyApplications(user.id) };
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermission('jobs:edit')
  @Get(':id/applications')
  async getJobApplications(
    @Param('id') jobId: string,
    @CurrentUser() user: { id: string }
  ) {
    return { data: await this.jobsService.getJobApplications(jobId, user.id) };
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermission('jobs:edit')
  @Patch('applications/:id/status')
  async updateApplicationStatus(
    @Param('id') applicationId: string,
    @Body() body: UpdateApplicationStatusDto,
    @CurrentUser() user: { id: string }
  ) {
    return {
      data: await this.jobsService.updateApplicationStatus(
        applicationId,
        user.id,
        body.status
      ),
    };
  }
}
