import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import { extensionForMimetype } from '../../../common/utils/upload-extension.util';
import { VerifyUploadContentInterceptor } from '../../../common/interceptors/verify-upload-content.interceptor';
import { SettingsService } from './settings.service';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CapabilityGuard } from '../../../common/guards/capability.guard';
import { ProfileContextGuard } from '../../../common/guards/profile-context.guard';
import { RequireProfileContext } from '../../../common/decorators/require-profile-context.decorator';
import { ProfileType } from '@prisma/client';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { RequireCapability } from '../../../common/decorators/require-capability.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import {
  UpdateCommerceInfoDto,
  UpdatePaymentSettingsDto,
  UpdateOperationSettingsDto,
  UpdateNotificationSettingsDto,
  UpdateModuleSettingsDto,
  UpdateBusinessNameDto,
  UpdatePriceGuardSettingsDto,
  UpdateLocationDto,
  UpdateFreelancerProfileDto,
} from './dto/update-settings.dto';
import { UpdateCommerceSlugDto } from './dto/update-commerce-slug.dto';

@Controller('settings')
@UseGuards(JwtAuthGuard, ProfileContextGuard, PermissionsGuard, CapabilityGuard)
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @RequirePermission('settings:view')
  getSettings(@CurrentUser() user: { id: string }) {
    return this.settingsService.getSettings(user.id);
  }

  @Patch('commerce')
  @RequirePermission('settings:edit')
  @RequireCapability('HAS_COMMERCE')
  updateCommerceInfo(
    @CurrentUser() user: { id: string },
    @Body() dto: UpdateCommerceInfoDto
  ) {
    return this.settingsService.updateCommerceInfo(user.id, dto);
  }

  // Logo y portada propios de la tienda pública. Sin imagen propia se usa la
  // foto y la portada del perfil del dueño.
  @Post('commerce/image/:kind')
  @RequirePermission('settings:edit')
  @RequireCapability('HAS_COMMERCE')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          const uploadPath = join(process.cwd(), 'uploads', 'stores');
          if (!existsSync(uploadPath))
            mkdirSync(uploadPath, { recursive: true });
          cb(null, uploadPath);
        },
        filename: (_req, file, cb) => {
          const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
          cb(null, unique + extensionForMimetype(file.mimetype));
        },
      }),
      fileFilter: (_req, file, cb) => {
        if (
          !file.mimetype.match(/^image\/(jpeg|png|webp)$/) ||
          !extensionForMimetype(file.mimetype)
        ) {
          return cb(
            new BadRequestException(
              'Solo se permiten imágenes (jpeg, png, webp)'
            ),
            false
          );
        }
        cb(null, true);
      },
      limits: { fileSize: 8 * 1024 * 1024 }, // 8 MB
    }),
    VerifyUploadContentInterceptor
  )
  uploadStoreImage(
    @CurrentUser() user: { id: string },
    @Param('kind') kind: string,
    @UploadedFile() file: Express.Multer.File
  ) {
    if (!file) throw new BadRequestException('No se recibió ningún archivo');
    return this.settingsService.setStoreImage(
      user.id,
      kind,
      `/uploads/stores/${file.filename}`
    );
  }

  @Delete('commerce/image/:kind')
  @RequirePermission('settings:edit')
  @RequireCapability('HAS_COMMERCE')
  removeStoreImage(
    @CurrentUser() user: { id: string },
    @Param('kind') kind: string
  ) {
    return this.settingsService.setStoreImage(user.id, kind, null);
  }

  // Sin @RequireCapability: a diferencia de 'commerce' (exige HAS_COMMERCE), este
  // endpoint lo usa el onboarding para ambos tipos de cuenta — el nombre se
  // guarda en Commerce.name o FreelancerSettings.professionalName según
  // corresponda (ver SettingsService.updateBusinessName).
  @Patch('business-name')
  @RequirePermission('settings:edit')
  updateBusinessName(
    @CurrentUser() user: { id: string },
    @Body() dto: UpdateBusinessNameDto
  ) {
    return this.settingsService.updateBusinessName(user.id, dto);
  }

  // Sin @RequireCapability, mismo criterio que 'business-name': ambos tipos
  // de cuenta fijan su ubicación base para MatchingService.
  @Patch('location')
  @RequirePermission('settings:edit')
  updateLocation(
    @CurrentUser() user: { id: string },
    @Body() dto: UpdateLocationDto
  ) {
    return this.settingsService.updateLocation(user.id, dto);
  }

  @Patch('payment')
  @RequirePermission('settings:edit')
  updatePaymentSettings(
    @CurrentUser() user: { id: string },
    @Body() dto: UpdatePaymentSettingsDto
  ) {
    return this.settingsService.updatePaymentSettings(user.id, dto);
  }

  @Get('commerce/check-slug')
  @RequirePermission('settings:view')
  @RequireCapability('HAS_COMMERCE')
  checkCommerceSlug(
    @CurrentUser() user: { id: string },
    @Query('slug') slug: string
  ) {
    if (!slug || slug.length < 3) {
      return {
        available: false,
        canChange: true,
        daysLeft: 0,
        nextChangeAt: null,
      };
    }
    return this.settingsService.checkCommerceSlugAvailability(user.id, slug);
  }

  @Patch('commerce/slug')
  @RequirePermission('settings:edit')
  @RequireCapability('HAS_COMMERCE')
  updateCommerceSlug(
    @CurrentUser() user: { id: string },
    @Body() dto: UpdateCommerceSlugDto
  ) {
    return this.settingsService.updateCommerceSlug(user.id, dto.slug);
  }

  // Simétrico a 'commerce' (HAS_COMMERCE): bio + redes del perfil público
  // profesional (se muestra en /p/:username) — ver SettingsService.updateFreelancerProfile.
  @Patch('freelancer/profile')
  @RequirePermission('settings:edit')
  @RequireCapability('HAS_PROFESSIONAL_PROFILE')
  @RequireProfileContext(ProfileType.PROFESSIONAL)
  updateFreelancerProfile(
    @CurrentUser() user: { id: string },
    @Body() dto: UpdateFreelancerProfileDto
  ) {
    return this.settingsService.updateFreelancerProfile(user.id, dto);
  }

  @Patch('operations')
  @RequirePermission('settings:edit')
  @RequireCapability('HAS_COMMERCE')
  updateOperationSettings(
    @CurrentUser() user: { id: string },
    @Body() dto: UpdateOperationSettingsDto
  ) {
    return this.settingsService.updateOperationSettings(user.id, dto);
  }

  @Patch('price-guard')
  @RequirePermission('settings:edit')
  @RequireCapability('HAS_COMMERCE')
  updatePriceGuardSettings(
    @CurrentUser() user: { id: string },
    @Body() dto: UpdatePriceGuardSettingsDto
  ) {
    return this.settingsService.updatePriceGuardSettings(user.id, dto);
  }

  @Patch('notifications')
  @RequirePermission('settings:edit')
  updateNotificationSettings(
    @CurrentUser() user: { id: string },
    @Body() dto: UpdateNotificationSettingsDto
  ) {
    return this.settingsService.updateNotificationSettings(user.id, dto);
  }

  @Get('modules')
  @RequirePermission('settings:view')
  getModuleSettings(@CurrentUser() user: { id: string }) {
    return this.settingsService.getModuleSettings(user.id);
  }

  @Patch('modules')
  @RequirePermission('settings:edit')
  updateModuleSettings(
    @CurrentUser() user: { id: string },
    @Body() dto: UpdateModuleSettingsDto
  ) {
    return this.settingsService.updateModuleSettings(user.id, dto);
  }
}
