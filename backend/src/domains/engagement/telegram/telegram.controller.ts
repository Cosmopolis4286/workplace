import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Headers,
  UseGuards,
  HttpCode,
  UnauthorizedException,
} from '@nestjs/common';
import { TelegramService } from './telegram.service';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RequireCapability } from '../../../common/decorators/require-capability.decorator';
import { CapabilityGuard } from '../../../common/guards/capability.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  RateLimitGuard,
  RateLimit,
} from '../../../common/guards/rate-limit.guard';
import { CommerceResolverService } from '../../../common/commerce-resolver/commerce-resolver.service';

@Controller('telegram')
export class TelegramController {
  constructor(
    private readonly telegram: TelegramService,
    private readonly prisma: PrismaService,
    private readonly commerceResolver: CommerceResolverService
  ) {}

  // ─── Generate link for a customer (commerce use) ─────────────────────────────

  @UseGuards(JwtAuthGuard, PermissionsGuard, CapabilityGuard)
  @RequireCapability('HAS_COMMERCE')
  @RequirePermission('customers:edit')
  @Get('link/:customerId')
  async getLink(
    @Param('customerId') customerId: string,
    @CurrentUser() user: { id: string }
  ) {
    const commerceId = await this.commerceResolver.resolve(user.id);

    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, commerceId },
      select: { id: true, name: true, telegramChatId: true },
    });

    if (!customer) {
      return { linked: false, url: null };
    }

    const token = await this.telegram.generateLinkToken(customerId, commerceId);
    const botUsername = this.telegram.getBotUsername();
    const url = botUsername
      ? `https://t.me/${botUsername}?start=${token}`
      : null;

    return {
      linked: !!customer.telegramChatId,
      url,
      token,
    };
  }

  // ─── Webhook: Telegram bot sends updates here ─────────────────────────────────
  // Sin JwtAuthGuard (Telegram no manda un JWT nuestro) — la autenticación
  // real es el secret token que Telegram reenvía en el header configurado
  // vía setWebhook({secret_token}). Sin él, cualquiera en internet podía
  // llamar este endpoint sin restricción alguna.

  // ─── Avisos del propio usuario ──────────────────────────────────────────────

  @UseGuards(JwtAuthGuard)
  @Get('me')
  async myStatus(@CurrentUser() user: { id: string }) {
    const row = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { telegramChatId: true },
    });
    return {
      linked: !!row?.telegramChatId,
      available: !!this.telegram.getBotUsername(),
    };
  }

  @UseGuards(JwtAuthGuard)
  @Post('me/link')
  async myLink(@CurrentUser() user: { id: string }) {
    const botUsername = this.telegram.getBotUsername();
    if (!botUsername) return { url: null };
    const token = await this.telegram.generateUserLinkToken(user.id);
    return { url: `https://t.me/${botUsername}?start=${token}` };
  }

  @UseGuards(JwtAuthGuard)
  @Delete('me')
  async unlink(@CurrentUser() user: { id: string }) {
    await this.telegram.unlinkUser(user.id);
    return { linked: false };
  }

  @Post('webhook')
  @UseGuards(RateLimitGuard)
  @RateLimit({ windowMs: 60_000, maxRequests: 30 })
  @HttpCode(200)
  async webhook(
    @Body() body: any,
    @Headers('x-telegram-bot-api-secret-token') secretToken: string | undefined
  ) {
    if (!this.telegram.verifyWebhookSecret(secretToken)) {
      throw new UnauthorizedException();
    }

    // Botón en línea tocado: se responde al instante, se quitan los botones
    // del mensaje (no se tocan dos veces) y se atiende como un mensaje más.
    const callback = body?.callback_query;
    if (callback) {
      const chatId = callback.message?.chat?.id;
      await this.telegram.answerCallbackQuery(String(callback.id ?? ''));
      if (
        chatId == null ||
        !TelegramService.isValidCallbackData(callback.data)
      ) {
        return { ok: true };
      }
      if (typeof callback.message?.message_id === 'number') {
        await this.telegram.clearButtons(
          String(chatId),
          callback.message.message_id
        );
      }
      const reply = await this.telegram.handleCallback(
        String(chatId),
        callback.data
      );
      if (reply) await this.telegram.sendReply(String(chatId), reply);
      return { ok: true };
    }

    const message = body?.message;
    if (!message) return { ok: true };

    const chatId = String(message.chat?.id);
    const text: string = message.text ?? '';

    if (text.startsWith('/start ')) {
      const startPayload = text.slice(7).trim();
      const reply = await this.telegram.processStart(chatId, startPayload);
      await this.telegram.sendMessage(chatId, reply);
    } else if (text === '/start') {
      await this.telegram.sendMessage(
        chatId,
        '👋 Hola. Escríbeme lo que buscas (por ejemplo: <i>pollo</i>, <i>plomero</i>, <i>moto mensajero</i>) y te muestro lo que hay en WorkPlace. Para recibir avisos, abre el enlace "Recibir avisos por Telegram" desde tu perfil.'
      );
    } else if (text && !text.startsWith('/')) {
      const reply = await this.telegram.handleText(chatId, text);
      if (reply) await this.telegram.sendReply(chatId, reply);
    }

    return { ok: true };
  }
}
