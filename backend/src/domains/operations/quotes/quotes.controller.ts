import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { QuotesService } from './quotes.service';
import { CreateQuoteDto, RespondQuoteDto } from './dto/quote.dto';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import {
  RateLimit,
  RateLimitGuard,
} from '../../../common/guards/rate-limit.guard';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';

// Quien arma presupuestos: cualquier usuario con sesión (comerciante o
// independiente). No mueve dinero; el límite es de abuso, no de permiso.
@UseGuards(JwtAuthGuard, RateLimitGuard)
@Controller('quotes')
export class QuotesController {
  constructor(private readonly quotes: QuotesService) {}

  @Post()
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 20,
    keyGenerator: (req) => `quote:create:${(req as any).user?.id}`,
  })
  create(@CurrentUser() user: { id: string }, @Body() dto: CreateQuoteDto) {
    return this.quotes.create(user.id, dto);
  }

  @Get('mine')
  listMine(@CurrentUser() user: { id: string }) {
    return this.quotes.listMine(user.id);
  }

  @Put(':id/cancel')
  cancel(
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string
  ) {
    return this.quotes.cancel(user.id, id);
  }
}

// Ruta pública (sin sesión): el cliente abre el enlace y responde. El token es
// el único secreto; se limita por IP para frenar el sondeo de enlaces.
@UseGuards(RateLimitGuard)
@Controller('public/quotes')
export class PublicQuotesController {
  constructor(private readonly quotes: QuotesService) {}

  @Get(':token')
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 30,
    keyGenerator: (req) => `quote:view:${req.ip}`,
  })
  view(@Param('token') token: string) {
    return this.quotes.getPublic(token);
  }

  @Post(':token/respond')
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 10,
    keyGenerator: (req) => `quote:respond:${req.ip}`,
  })
  respond(@Param('token') token: string, @Body() dto: RespondQuoteDto) {
    return this.quotes.respond(token, dto);
  }
}
