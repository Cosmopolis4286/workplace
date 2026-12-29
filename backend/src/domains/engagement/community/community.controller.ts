import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { existsSync, mkdirSync } from 'fs';
import { join } from 'path';
import { CommunityPostType, Role } from '@prisma/client';
import { CommunityService } from './community.service';
import { CommunityAlertsService } from './community-alerts.service';
import {
  AddCaptainDto,
  CommentDto,
  CommunityAlertDto,
  CreatePostDto,
  HelpfulDto,
  InterestDto,
  ModerateDto,
  ReportDto,
  ResolveDto,
} from './dto/community.dto';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../../common/guards/optional-jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import {
  RateLimit,
  RateLimitGuard,
} from '../../../common/guards/rate-limit.guard';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { VerifyUploadContentInterceptor } from '../../../common/interceptors/verify-upload-content.interceptor';
import { extensionForMimetype } from '../../../common/utils/upload-extension.util';
import { MAX_POST_PHOTOS } from './community.util';

const writeLimit = (name: string) =>
  RateLimit({
    windowMs: 60_000,
    maxRequests: 20,
    keyGenerator: (req) => `community:${name}:${(req as any).user?.id}`,
  });

// Sin sesión: el feed y cada publicación se ven con un enlace de WhatsApp. Se
// limita por IP para frenar el rastreo.
@UseGuards(RateLimitGuard)
@Controller('public/community')
export class PublicCommunityController {
  constructor(private readonly community: CommunityService) {}

  @Get('feed')
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 60,
    keyGenerator: (req) => `community:feed:${req.ip}`,
  })
  feed(
    @Query('municipality') municipality?: string,
    @Query('parish') parish?: string,
    @Query('type') type?: string,
    @Query('cursor') cursor?: string,
    @Query('q') q?: string,
    @Query('seeking') seeking?: string
  ) {
    return this.community.feed({
      seeking: seeking === '1' || seeking === 'true',
      q: q?.trim().slice(0, 80) || undefined,
      municipality: municipality?.slice(0, 80) || undefined,
      parish: parish?.slice(0, 80) || undefined,
      type: (Object.values(CommunityPostType) as string[]).includes(type ?? '')
        ? (type as CommunityPostType)
        : undefined,
      cursor: cursor && /^[0-9a-f-]{36}$/i.test(cursor) ? cursor : undefined,
    });
  }

  @Get('today')
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 60,
    keyGenerator: (req) => `community:today:${req.ip}`,
  })
  today(@Query('municipality') municipality?: string) {
    return this.community.today(municipality?.slice(0, 80) || undefined);
  }

  @Get('neighbors/:id')
  @UseGuards(OptionalJwtAuthGuard)
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 60,
    keyGenerator: (req) => `community:neighbor:${req.ip}`,
  })
  neighbor(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: { id: string } | null
  ) {
    return this.community.neighbor(id, user);
  }

  // Con sesión (opcional) se ve el WhatsApp del autor si lo permitió.
  @Get('posts/:id')
  @UseGuards(OptionalJwtAuthGuard)
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 60,
    keyGenerator: (req) => `community:post:${req.ip}`,
  })
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: { id: string; role?: string } | null
  ) {
    return this.community.detail(id, user);
  }
}

@UseGuards(JwtAuthGuard, RateLimitGuard)
@Controller('community')
export class CommunityController {
  constructor(
    private readonly community: CommunityService,
    private readonly alertsService: CommunityAlertsService
  ) {}

  @Get('mine')
  mine(@CurrentUser() user: { id: string }) {
    return this.community.mine(user.id);
  }

  @Get('following')
  following(
    @CurrentUser() user: { id: string },
    @Query('cursor') cursor?: string
  ) {
    return this.community.followingFeed(
      user.id,
      cursor && /^[0-9a-f-]{36}$/i.test(cursor) ? cursor : undefined
    );
  }

  // Fotos de una publicación: se suben aparte (ya comprimidas por la app) y su
  // URL se manda al publicar. Solo imágenes y con el contenido verificado.
  @Post('photos')
  @writeLimit('photos')
  @UseInterceptors(
    FilesInterceptor('files', MAX_POST_PHOTOS, {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          const dir = join(process.cwd(), 'uploads', 'community');
          if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
          cb(null, dir);
        },
        filename: (_req, file, cb) => {
          const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
          cb(null, unique + extensionForMimetype(file.mimetype));
        },
      }),
      fileFilter: (_req, file, cb) => {
        if (
          !/^image\/(jpeg|png|webp)$/.test(file.mimetype) ||
          !extensionForMimetype(file.mimetype)
        )
          return cb(
            new BadRequestException(
              'Solo se permiten fotos (jpeg, png o webp)'
            ),
            false
          );
        cb(null, true);
      },
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
    VerifyUploadContentInterceptor
  )
  photos(@UploadedFiles() files: Express.Multer.File[]) {
    if (!files?.length)
      throw new BadRequestException('No se recibió ninguna foto');
    return {
      data: files.map((f) => ({ url: `/uploads/community/${f.filename}` })),
    };
  }

  // ── Capitanes de zona: solo lo que está en revisión de su zona ───────────

  @Get('captain/me')
  captainMe(@CurrentUser() user: { id: string }) {
    return this.community.captainMe(user.id);
  }

  @Get('captain/queue')
  captainQueue(@CurrentUser() user: { id: string }) {
    return this.community.captainQueue(user.id);
  }

  @Put('captain/posts/:id')
  @writeLimit('captain')
  captainPost(
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModerateDto
  ) {
    return this.community.captainModeratePost(
      user.id,
      id,
      dto.action,
      dto.reason
    );
  }

  @Put('captain/comments/:id')
  @writeLimit('captain')
  captainComment(
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModerateDto
  ) {
    return this.community.captainModerateComment(user.id, id, dto.action);
  }

  @Put('comments/:id/helpful')
  @writeLimit('helpful')
  helpful(
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: HelpfulDto
  ) {
    return this.community.setHelpful(user.id, id, dto.helpful);
  }

  @Put('neighbors/:id/follow')
  @writeLimit('follow')
  follow(
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string
  ) {
    return this.community.follow(user.id, id);
  }

  @Delete('neighbors/:id/follow')
  @writeLimit('follow')
  unfollow(
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string
  ) {
    return this.community.unfollow(user.id, id);
  }

  @Post('posts')
  @writeLimit('create')
  create(@CurrentUser() user: { id: string }, @Body() dto: CreatePostDto) {
    return this.community.create(user.id, dto);
  }

  @Post('posts/:id/comments')
  @writeLimit('comment')
  comment(
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CommentDto
  ) {
    return this.community.comment(user.id, id, dto);
  }

  @Put('posts/:id/resolve')
  @writeLimit('resolve')
  resolve(
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveDto
  ) {
    return this.community.resolve(user.id, id, dto?.thanksCommentIds);
  }

  // Alertas de zona: cada vecino ve y borra solo las suyas.
  @Get('alerts')
  alerts(@CurrentUser() user: { id: string }) {
    return this.alertsService.list(user.id);
  }

  @Post('alerts')
  @writeLimit('alert')
  createAlert(
    @CurrentUser() user: { id: string },
    @Body() dto: CommunityAlertDto
  ) {
    return this.alertsService.create(
      user.id,
      dto.query,
      dto.municipality,
      dto.parish
    );
  }

  @Delete('alerts/:id')
  @HttpCode(204)
  async removeAlert(
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string
  ) {
    await this.alertsService.remove(user.id, id);
  }

  // «Yo también»: sumar o quitar el interés propio en un pedido o aviso.
  @Put('posts/:id/interest')
  @writeLimit('interest')
  interest(
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: InterestDto
  ) {
    return this.community.setInterest(user.id, id, dto.on);
  }

  @Put('posts/:id/renew')
  @writeLimit('renew')
  renew(
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string
  ) {
    return this.community.renew(user.id, id);
  }

  @Delete('posts/:id')
  @writeLimit('remove')
  remove(
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string
  ) {
    return this.community.removeOwn(user.id, id);
  }

  @Post('reports')
  @writeLimit('report')
  report(@CurrentUser() user: { id: string }, @Body() dto: ReportDto) {
    return this.community.report(user.id, dto);
  }
}

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.SUPERADMIN, Role.ADMIN)
@Controller('community/moderation')
export class CommunityModerationController {
  constructor(private readonly community: CommunityService) {}

  @Get()
  queue() {
    return this.community.moderationQueue();
  }

  @Get('metrics')
  metrics(
    @Query('days') days?: string,
    @Query('municipality') municipality?: string
  ) {
    return this.community.metrics(
      Number(days) || undefined,
      municipality?.slice(0, 80) || undefined
    );
  }

  @Get('captains')
  captains() {
    return this.community.listCaptains();
  }

  @Post('captains')
  addCaptain(@CurrentUser() user: { id: string }, @Body() dto: AddCaptainDto) {
    return this.community.addCaptain(user.id, dto);
  }

  @Delete('captains/:id')
  removeCaptain(
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string
  ) {
    return this.community.removeCaptain(user.id, id);
  }

  @Put('posts/:id')
  post(
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModerateDto
  ) {
    return this.community.moderatePost(user.id, id, dto.action, dto.reason);
  }

  @Put('comments/:id')
  comment(
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModerateDto
  ) {
    return this.community.moderateComment(user.id, id, dto.action);
  }
}
