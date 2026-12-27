import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CommunityPostType, Role } from '@prisma/client';
import { CommunityService } from './community.service';
import {
  CommentDto,
  CreatePostDto,
  ModerateDto,
  ReportDto,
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
    @Query('cursor') cursor?: string
  ) {
    return this.community.feed({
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
  constructor(private readonly community: CommunityService) {}

  @Get('mine')
  mine(@CurrentUser() user: { id: string }) {
    return this.community.mine(user.id);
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
    @Param('id', ParseUUIDPipe) id: string
  ) {
    return this.community.resolve(user.id, id);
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
