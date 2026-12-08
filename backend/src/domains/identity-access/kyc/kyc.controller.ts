import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import type { Response } from 'express';
import { extensionForMimetype } from '../../../common/utils/upload-extension.util';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import {
  RateLimitGuard,
  RateLimit,
} from '../../../common/guards/rate-limit.guard';
import { KycService } from './kyc.service';
import { SubmitVerificationDto } from './dto/submit-verification.dto';
import { ReviewVerificationDto } from './dto/review-verification.dto';
import { RequestEnhancedReviewDto } from './dto/request-enhanced-review.dto';
import { ReviewEnhancedReviewDto } from './dto/review-enhanced-review.dto';
import { RevokeEnhancedReviewDto } from './dto/revoke-enhanced-review.dto';
import { VerifyUploadContentInterceptor } from '../../../common/interceptors/verify-upload-content.interceptor';

// Fuera del árbol "uploads/" (montado públicamente con useStaticAssets en
// app.module.ts) para que estas imágenes NUNCA sean accesibles sin pasar por
// el endpoint autenticado de abajo, sin depender de un patrón "exclude".
const KYC_UPLOADS_DIR = join(process.cwd(), 'private-uploads', 'kyc');

const kycImageStorage = diskStorage({
  destination: (_req, _file, cb) => {
    if (!existsSync(KYC_UPLOADS_DIR))
      mkdirSync(KYC_UPLOADS_DIR, { recursive: true });
    cb(null, KYC_UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, unique + extensionForMimetype(file.mimetype));
  },
});

const kycImageFileFilter = (_req: any, file: Express.Multer.File, cb: any) => {
  if (!file.mimetype.match(/^image\/(jpeg|png|webp)$/)) {
    return cb(
      new BadRequestException('Solo se permiten imágenes (jpeg, png, webp)'),
      false
    );
  }
  cb(null, true);
};

@UseGuards(JwtAuthGuard, RolesGuard, RateLimitGuard)
@Controller('kyc')
export class KycController {
  constructor(private readonly kycService: KycService) {}

  @Get('me')
  getMyStatus(@CurrentUser() user: any) {
    return this.kycService.getMyStatus(user.id);
  }

  @Post('me/enhanced-review/request')
  @RateLimit({
    windowMs: 60_000 * 60,
    maxRequests: 3,
    keyGenerator: (req) =>
      `kyc:enhanced-review:request:${(req as any).user?.id}`,
  })
  requestEnhancedReview(
    @CurrentUser() user: any,
    @Body() dto: RequestEnhancedReviewDto
  ) {
    return this.kycService.requestEnhancedReview(user.id, dto.reason);
  }

  @Post('me/submit')
  @RateLimit({
    windowMs: 60_000 * 60,
    maxRequests: 5,
    keyGenerator: (req) => `kyc:submit:${(req as any).user?.id}`,
  })
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'frontImage', maxCount: 1 },
        { name: 'backImage', maxCount: 1 },
        { name: 'selfieImage', maxCount: 1 },
      ],
      {
        storage: kycImageStorage,
        fileFilter: kycImageFileFilter,
        limits: { fileSize: 8 * 1024 * 1024 },
      }
    ),
    VerifyUploadContentInterceptor
  )
  submit(
    @CurrentUser() user: any,
    @Body() dto: SubmitVerificationDto,
    @UploadedFiles()
    files: {
      frontImage?: Express.Multer.File[];
      backImage?: Express.Multer.File[];
      selfieImage?: Express.Multer.File[];
    }
  ) {
    const frontImage = files?.frontImage?.[0];
    const selfieImage = files?.selfieImage?.[0];
    if (!frontImage)
      throw new BadRequestException('Falta la foto frontal del documento');
    if (!selfieImage)
      throw new BadRequestException('Falta la selfie de verificación');

    // No son URLs públicas reales — solo se guarda el nombre de archivo bajo un
    // prefijo identificable; resolveImageFilename() solo usa la última parte.
    return this.kycService.submit(user.id, dto, {
      frontImageUrl: `private-kyc/${frontImage.filename}`,
      backImageUrl: files?.backImage?.[0]
        ? `private-kyc/${files.backImage[0].filename}`
        : undefined,
      selfieImageUrl: `private-kyc/${selfieImage.filename}`,
    });
  }

  // ─── Imágenes (dueño o admin) ─────────────────────────────────────────────────
  // Las fotos de documento/selfie son PII sensible: no se sirven desde la carpeta
  // estática pública (ver app.module.ts), sólo a través de este endpoint autenticado.

  @Get(':id/image/:field')
  async getImage(
    @Param('id') id: string,
    @Param('field') field: string,
    @CurrentUser() user: any,
    @Res() res: Response
  ) {
    const filename = await this.kycService.resolveImageFilename(
      id,
      field,
      user.id,
      user.role
    );
    return res.sendFile(filename, { root: KYC_UPLOADS_DIR });
  }

  // ─── Admin ────────────────────────────────────────────────────────────────────

  @Get('admin/pending')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  findAllPending(@Query('page') page = '1', @Query('limit') limit = '20') {
    return this.kycService.findAllPending(
      parseInt(page, 10),
      parseInt(limit, 10)
    );
  }

  @Get('admin/:id')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.kycService.findOne(id, user.role, user.id);
  }

  @Get('admin/enhanced-review/pending')
  @Roles(Role.SUPERADMIN)
  findAllPendingEnhancedReviews(
    @Query('page') page = '1',
    @Query('limit') limit = '20'
  ) {
    return this.kycService.findAllPendingEnhancedReviews(
      parseInt(page, 10),
      parseInt(limit, 10)
    );
  }

  @Get('admin/enhanced-review/active')
  @Roles(Role.SUPERADMIN)
  findActiveEnhancedReviews(
    @Query('page') page = '1',
    @Query('limit') limit = '20'
  ) {
    return this.kycService.findActiveEnhancedReviews(
      parseInt(page, 10),
      parseInt(limit, 10)
    );
  }

  @Patch('admin/enhanced-review/:id/review')
  @Roles(Role.SUPERADMIN)
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 20,
    keyGenerator: (req) =>
      `kyc:enhanced-review:decision:${(req as any).user?.id}`,
  })
  reviewEnhancedRequest(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Body() dto: ReviewEnhancedReviewDto
  ) {
    return this.kycService.reviewEnhancedRequest(id, user.id, dto);
  }

  @Patch('admin/enhanced-review/:id/revoke')
  @Roles(Role.SUPERADMIN)
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 20,
    keyGenerator: (req) =>
      `kyc:enhanced-review:revoke:${(req as any).user?.id}`,
  })
  revokeEnhancedReview(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Body() dto: RevokeEnhancedReviewDto
  ) {
    return this.kycService.revokeEnhancedReview(id, user.id, dto.reason);
  }

  @Patch('admin/:id/review')
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 30,
    keyGenerator: (req) => `kyc:review:${(req as any).user?.id}`,
  })
  review(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Body() dto: ReviewVerificationDto
  ) {
    return this.kycService.review(id, user.id, dto);
  }
}
