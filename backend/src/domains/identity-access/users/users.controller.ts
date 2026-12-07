import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { I18nService } from 'nestjs-i18n';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { UsersService } from './users.service';
import { AccountDeletionService } from './account-deletion.service';
import { AuditService } from '../audit/audit.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateOwnProfileDto } from './dto/update-own-profile.dto';
import {
  canAssignRole,
  assignableRolesFor,
} from '../../../common/utils/role-hierarchy.util';
import {
  ACCOUNT_SUSPENSION_REASONS,
  ReactivateAccountDto,
  SuspendAccountDto,
  suspensionReasonLabel,
} from './dto/account-status.dto';

function parseUserStatus(status?: 'ACTIVE' | 'INACTIVE'): boolean | undefined {
  if (status === 'ACTIVE') return true;
  if (status === 'INACTIVE') return false;
  return undefined;
}

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly accountDeletionService: AccountDeletionService,
    private readonly audit: AuditService,
    private readonly i18n: I18nService
  ) {}

  @Get()
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  async findAll(
    @CurrentUser() caller: { id: string; role: Role },
    @Query('role') roleFilter?: Role,
    @Query('categoryId') categoryId?: string,
    @Query('subcategoryId') subcategoryId?: string,
    @Query('search') search?: string,
    @Query('profileKind')
    profileKind?: 'BUSINESS' | 'FREELANCER' | 'SERVICE_PROVIDER',
    @Query('status') status?: 'ACTIVE' | 'INACTIVE',
    @Query('page') page = '1',
    @Query('limit') limit = '20'
  ) {
    const allowedRoles = assignableRolesFor(caller.role);

    // buildUsersWhere (compartido con /permissions/users) ya intersecta
    // roleFilter con allowedRoles, devolviendo vacío si no hay solapamiento.
    return this.usersService.findAllUsers({
      roleFilter,
      allowedRoles,
      categoryId,
      subcategoryId,
      search,
      profileKind,
      isActive: parseUserStatus(status),
      page: parseInt(page),
      limit: parseInt(limit),
    });
  }

  /** Motivos de suspensión para el selector del panel. */
  @Get('suspension-reasons')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  getSuspensionReasons() {
    return ACCOUNT_SUSPENSION_REASONS;
  }

  @Get('stats')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  async getStats(
    @CurrentUser() caller: { id: string; role: Role },
    @Query('role') roleFilter?: Role,
    @Query('categoryId') categoryId?: string,
    @Query('subcategoryId') subcategoryId?: string,
    @Query('search') search?: string,
    @Query('profileKind')
    profileKind?: 'BUSINESS' | 'FREELANCER' | 'SERVICE_PROVIDER',
    @Query('status') status?: 'ACTIVE' | 'INACTIVE'
  ) {
    const allowedRoles = assignableRolesFor(caller.role);

    return this.usersService.getUsersStats({
      roleFilter,
      allowedRoles,
      categoryId,
      subcategoryId,
      search,
      profileKind,
      isActive: parseUserStatus(status),
    });
  }

  /** Tiendas y su visibilidad pública (solo lectura). */
  @Get('admin-stores')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  async adminStores(
    @Query('search') search?: string,
    @Query('visibility') visibility?: string,
    @Query('page') page = '1',
    @Query('limit') limit = '20'
  ) {
    return this.usersService.findAdminStores({
      search,
      visibility:
        visibility === 'PUBLIC' || visibility === 'HIDDEN'
          ? visibility
          : undefined,
      page: parseInt(page) || 1,
      limit: parseInt(limit) || 20,
    });
  }

  // ─── Categories endpoints ──────────────────────────────────────────────────

  @Get('categories')
  @UseGuards(JwtAuthGuard)
  getCategories() {
    return this.usersService.findAllCategories();
  }

  @Get('categories/:categoryId/subcategories')
  @UseGuards(JwtAuthGuard)
  getSubcategories(@Param('categoryId') categoryId: string) {
    return this.usersService.findSubcategoriesByCategory(categoryId);
  }

  @Get('subcategories')
  @UseGuards(JwtAuthGuard)
  getAllSubcategories() {
    return this.usersService.findAllSubcategories();
  }

  @Post('categories')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  createCategory(
    @Body() body: { name: string; icon?: string; allowedModules?: string[] }
  ) {
    return this.usersService.createCategory(body);
  }

  @Put('categories/:id')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  updateCategory(
    @Param('id') id: string,
    @Body() body: { name?: string; icon?: string; allowedModules?: string[] }
  ) {
    return this.usersService.updateCategory(id, body);
  }

  @Delete('categories/:id')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  deleteCategory(@Param('id') id: string) {
    return this.usersService.deleteCategory(id);
  }

  // ─── Subcategories endpoints ───────────────────────────────────────────────

  @Post('categories/:categoryId/subcategories')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  createSubcategory(
    @Param('categoryId') categoryId: string,
    @Body()
    body: {
      name: string;
      icon?: string;
      description?: string;
      allowedModules?: string[];
    }
  ) {
    return this.usersService.createSubcategory(categoryId, body);
  }

  @Put('subcategories/:id')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  updateSubcategory(
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      icon?: string;
      description?: string;
      allowedModules?: string[];
    }
  ) {
    return this.usersService.updateSubcategory(id, body);
  }

  @Delete('subcategories/:id')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  deleteSubcategory(@Param('id') id: string) {
    return this.usersService.deleteSubcategory(id);
  }

  @Get(':id')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  async findOne(
    @Param('id') id: string,
    @CurrentUser() caller: { id: string; role: Role }
  ) {
    const target = await this.usersService.findById(id);
    if (!canAssignRole(caller.role, target.role as Role)) {
      throw new ForbiddenException(this.i18n.t('users.permissions.view_user'));
    }
    return target;
  }

  @Get(':id/admin-overview')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  async getAdminOverview(
    @Param('id') id: string,
    @CurrentUser() caller: { id: string; role: Role }
  ) {
    const target = await this.usersService.findById(id);
    if (!canAssignRole(caller.role, target.role as Role)) {
      throw new ForbiddenException(this.i18n.t('users.permissions.view_user'));
    }
    return this.usersService.getAdminOverview(id);
  }

  @Post()
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  async create(
    @Body() dto: CreateUserDto,
    @CurrentUser() caller: { id: string; role: Role }
  ) {
    if (!canAssignRole(caller.role, dto.role)) {
      throw new ForbiddenException(
        this.i18n.t('users.permissions.create_role')
      );
    }
    const created = await this.usersService.createUser(dto);
    await this.audit.log({
      userId: caller.id,
      userRole: caller.role,
      action: 'CREATE',
      module: 'users',
      entityId: created.id,
      summary: 'Cuenta creada desde administración',
      details: { targetEmail: created.email, targetRole: created.role },
    });
    return created;
  }

  @Put(':id')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() caller: { id: string; role: Role }
  ) {
    const target = await this.usersService.findById(id);
    if (caller.id === id && dto.role && dto.role !== target.role) {
      throw new ForbiddenException(
        this.i18n.t('users.permissions.self_role_change')
      );
    }
    if (!canAssignRole(caller.role, target.role as Role)) {
      throw new ForbiddenException(this.i18n.t('users.permissions.edit_user'));
    }
    if (dto.role && !canAssignRole(caller.role, dto.role)) {
      throw new ForbiddenException(
        this.i18n.t('users.permissions.assign_role')
      );
    }
    const updated = await this.usersService.updateUser(id, dto);
    await this.audit.log({
      userId: caller.id,
      userRole: caller.role,
      action: 'UPDATE',
      module: 'users',
      entityId: id,
      summary: 'Cuenta actualizada desde administración',
      details: {
        changedFields: Object.keys(dto),
        previousRole: target.role,
        newRole: updated.role,
      },
    });
    return updated;
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  async updateOwnProfile(
    @Param('id') id: string,
    @Body() dto: UpdateOwnProfileDto,
    @CurrentUser() caller: { id: string; role: Role }
  ) {
    if (caller.id !== id) {
      throw new ForbiddenException(
        this.i18n.t('users.permissions.edit_own_profile_only')
      );
    }
    return this.usersService.updateOwnProfile(id, dto);
  }

  @Patch(':id/suspend')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  async suspend(
    @Param('id') id: string,
    @Body() dto: SuspendAccountDto,
    @CurrentUser() caller: { id: string; role: Role }
  ) {
    await this.assertCanChangeStatus(id, caller);
    const result = await this.usersService.setAccountStatus(id, {
      active: false,
      reason: dto.reason,
      note: dto.note,
      actorId: caller.id,
    });
    if (result.changed) {
      await this.audit.log({
        userId: caller.id,
        userRole: caller.role,
        action: 'UPDATE',
        module: 'users',
        entityId: id,
        summary: `Cuenta suspendida desde administración: ${suspensionReasonLabel(dto.reason)}`,
        details: {
          targetUserId: id,
          isActive: false,
          reason: dto.reason,
          note: dto.note ?? null,
        },
      });
    }
    return {
      id: result.id,
      isActive: result.isActive,
      changed: result.changed,
    };
  }

  @Patch(':id/reactivate')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  async reactivate(
    @Param('id') id: string,
    @Body() dto: ReactivateAccountDto,
    @CurrentUser() caller: { id: string; role: Role }
  ) {
    await this.assertCanChangeStatus(id, caller);
    const result = await this.usersService.setAccountStatus(id, {
      active: true,
      actorId: caller.id,
    });
    if (result.changed) {
      await this.audit.log({
        userId: caller.id,
        userRole: caller.role,
        action: 'UPDATE',
        module: 'users',
        entityId: id,
        summary: 'Cuenta reactivada desde administración',
        details: {
          targetUserId: id,
          isActive: true,
          previousReason: result.previous.suspensionReason,
          previousNote: result.previous.suspensionNote,
          note: dto.note ?? null,
        },
      });
    }
    return {
      id: result.id,
      isActive: result.isActive,
      changed: result.changed,
    };
  }

  /** Nadie cambia el estado de su propia cuenta ni el de un rol igual o mayor. */
  private async assertCanChangeStatus(
    id: string,
    caller: { id: string; role: Role }
  ) {
    if (caller.id === id) {
      throw new ForbiddenException(
        'No puedes cambiar el estado de tu propia cuenta desde administración'
      );
    }
    const target = await this.usersService.findById(id);
    if (!canAssignRole(caller.role, target.role as Role)) {
      throw new ForbiddenException(
        this.i18n.t('users.permissions.modify_user')
      );
    }
  }

  @Delete(':id')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  async remove(
    @Param('id') id: string,
    @CurrentUser() caller: { id: string; role: Role }
  ) {
    if (caller.id === id) {
      throw new ForbiddenException(
        'No puedes eliminar tu propia cuenta desde administración'
      );
    }
    const target = await this.usersService.findById(id);
    if (!canAssignRole(caller.role, target.role as Role)) {
      throw new ForbiddenException(
        this.i18n.t('users.permissions.delete_user')
      );
    }
    // La eliminación administrativa usa el mismo flujo de anonimización y
    // protección financiera que la baja solicitada por el propio usuario.
    await this.accountDeletionService.deleteAccount(id, {
      actor: {
        id: caller.id,
        email: (caller as { email?: string }).email,
        role: caller.role,
      },
    });
    return { message: 'Cuenta anonimizada correctamente' };
  }

  @Get(':id/profile-completion')
  async getProfileCompletion(
    @Param('id') id: string,
    @CurrentUser() caller: { id: string; role: Role }
  ) {
    // Solo el propio usuario o admins pueden ver esta información
    if (caller.id !== id && !['SUPERADMIN', 'ADMIN'].includes(caller.role)) {
      throw new ForbiddenException(this.i18n.t('users.permissions.view_info'));
    }

    return this.usersService.getProfileCompletion(id);
  }
}
