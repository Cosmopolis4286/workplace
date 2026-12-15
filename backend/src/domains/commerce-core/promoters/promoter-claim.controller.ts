import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import {
  RateLimit,
  RateLimitGuard,
} from '../../../common/guards/rate-limit.guard';
import { PromoterClaimService } from './promoter-claim.service';
import { ClaimCompleteDto, ClaimRequestDto } from './dto/promoter.dto';

const byIp = (prefix: string) => (req: unknown) =>
  `${prefix}:${(req as any).ip}`;

/** Reclamo de cuenta por el dueño: público, sin sesión, con tope por IP. */
@UseGuards(RateLimitGuard)
@Controller('promoters/claim')
export class PromoterClaimController {
  constructor(private readonly claim: PromoterClaimService) {}

  @Post('request')
  @HttpCode(200)
  @RateLimit({
    windowMs: 60_000 * 15,
    maxRequests: 10,
    keyGenerator: byIp('promoter-claim:request'),
  })
  request(@Body() dto: ClaimRequestDto) {
    return this.claim.requestCode(dto.phone);
  }

  @Post('complete')
  @HttpCode(200)
  @RateLimit({
    windowMs: 60_000 * 15,
    maxRequests: 20,
    keyGenerator: byIp('promoter-claim:complete'),
  })
  complete(@Body() dto: ClaimCompleteDto) {
    return this.claim.complete(dto);
  }
}
