import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../prisma/prisma.service';
import { randomBytes } from 'crypto';
import { RedisService } from '../../../redis/redis.service';
import type {
  TelegramBotFacade,
  TelegramButton,
  TelegramCallbackHandler,
  TelegramReply,
  TelegramTextHandler,
} from './telegram.facade';

@Injectable()
export class TelegramService implements TelegramBotFacade {
  private readonly logger = new Logger(TelegramService.name);
  private readonly botToken: string;
  private readonly apiBase: string;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService
  ) {
    this.botToken = this.config.get<string>('TELEGRAM_BOT_TOKEN') ?? '';
    this.apiBase = `https://api.telegram.org/bot${this.botToken}`;
  }

  private readonly textHandlers: TelegramTextHandler[] = [];

  registerTextHandler(handler: TelegramTextHandler): void {
    this.textHandlers.push(handler);
  }

  private readonly callbackHandlers: TelegramCallbackHandler[] = [];

  registerCallbackHandler(handler: TelegramCallbackHandler): void {
    this.callbackHandlers.push(handler);
  }

  /** Telegram solo admite en callback_data hasta 64 bytes; aquí, solo [\w:.-]. */
  static isValidCallbackData(data: unknown): data is string {
    return typeof data === 'string' && /^[\w:.-]{1,64}$/.test(data);
  }

  /** Atiende un botón tocado con el primer manejador que lo reconozca. */
  async handleCallback(
    chatId: string,
    data: string
  ): Promise<TelegramReply | null> {
    if (!TelegramService.isValidCallbackData(data)) return null;
    for (const handler of this.callbackHandlers) {
      try {
        const reply = await handler(chatId, data);
        if (reply) return reply;
      } catch (e) {
        this.logger.warn(`Telegram callback error: ${(e as Error).message}`);
        return '⚠️ No pude procesar esa opción ahora. Intenta de nuevo en un momento.';
      }
    }
    return 'Esa opción ya no está disponible. Escribe lo que buscas para empezar de nuevo.';
  }

  /** Responde un texto libre con el primer manejador que lo reconozca. */
  async handleText(
    chatId: string,
    text: string
  ): Promise<TelegramReply | null> {
    for (const handler of this.textHandlers) {
      try {
        const reply = await handler(chatId, text);
        if (reply) return reply;
      } catch (e) {
        this.logger.warn(`Telegram handler error: ${(e as Error).message}`);
        return '⚠️ No pude procesar tu mensaje ahora. Intenta de nuevo en un momento.';
      }
    }
    return null;
  }

  // ─── Send a message to a specific chat ──────────────────────────────────────

  /** Envía una respuesta de un manejador: texto solo o con botones. */
  async sendReply(chatId: string, reply: TelegramReply): Promise<void> {
    if (typeof reply === 'string') return this.sendMessage(chatId, reply);
    return this.sendMessage(chatId, reply.text, reply.buttons);
  }

  /** Quita el aviso de «cargando» del botón tocado. */
  async answerCallbackQuery(callbackQueryId: string): Promise<void> {
    if (!this.botToken) return;
    await this.call('answerCallbackQuery', {
      callback_query_id: callbackQueryId,
    });
  }

  /** Quita los botones de un mensaje (para que no se toquen dos veces). */
  async clearButtons(chatId: string, messageId: number): Promise<void> {
    if (!this.botToken) return;
    await this.call('editMessageReplyMarkup', {
      chat_id: chatId,
      message_id: messageId,
      reply_markup: { inline_keyboard: [] },
    });
  }

  private async call(method: string, payload: object): Promise<void> {
    try {
      const res = await fetch(`${this.apiBase}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        this.logger.warn(`Telegram ${method} failed: ${await res.text()}`);
      }
    } catch (e) {
      this.logger.warn(`Telegram ${method} error: ${(e as Error).message}`);
    }
  }

  async sendMessage(
    chatId: string,
    text: string,
    buttons?: TelegramButton[][]
  ): Promise<void> {
    if (!this.botToken) return;
    try {
      const res = await fetch(`${this.apiBase}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: 'HTML',
          ...(buttons?.length
            ? {
                reply_markup: {
                  inline_keyboard: buttons.map((row) =>
                    row.map((b) => ({ text: b.text, callback_data: b.data }))
                  ),
                },
              }
            : {}),
        }),
      });
      if (!res.ok) {
        const err = await res.text();
        this.logger.warn(`Telegram sendMessage failed: ${err}`);
      }
    } catch (e) {
      this.logger.warn(`Telegram sendMessage error: ${(e as Error).message}`);
    }
  }

  /** Publica en un chat o canal y dice si Telegram lo aceptó. */
  async postMessage(chatId: string, text: string): Promise<boolean> {
    if (!this.botToken) return false;
    try {
      const res = await fetch(`${this.apiBase}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
      });
      if (!res.ok) {
        this.logger.warn(`Telegram postMessage failed: ${await res.text()}`);
      }
      return res.ok;
    } catch (e) {
      this.logger.warn(`Telegram postMessage error: ${(e as Error).message}`);
      return false;
    }
  }

  // ─── Notify a customer linked to a specific order ────────────────────────────

  async notifyCustomer(customerId: string, text: string): Promise<void> {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: { telegramChatId: true },
    });
    if (!customer?.telegramChatId) return;
    await this.sendMessage(customer.telegramChatId, text);
  }

  // ─── Enlaces de vinculación ─────────────────────────────────────────────────
  //
  // Telegram solo acepta en ?start= hasta 64 caracteres [A-Za-z0-9_-]. Antes
  // se mandaba un JWT completo (más largo y con puntos), así que el enlace
  // nunca llegaba al bot. Ahora el enlace lleva un token corto y aleatorio, y
  // a qué corresponde se guarda en Redis por 24 h, de un solo uso.

  private static readonly LINK_TTL_SECONDS = 24 * 60 * 60;

  private async createLinkToken(prefix: 'c' | 'u', value: object) {
    const token = `${prefix}_${randomBytes(16).toString('hex')}`;
    await this.redis.setex(
      `telegram:link:${token}`,
      TelegramService.LINK_TTL_SECONDS,
      JSON.stringify(value)
    );
    return token;
  }

  /** Enlace para que un cliente del POS reciba avisos de sus pedidos. */
  generateLinkToken(customerId: string, commerceId: string): Promise<string> {
    return this.createLinkToken('c', { customerId, commerceId });
  }

  /** Enlace para que un usuario reciba sus avisos importantes por Telegram. */
  generateUserLinkToken(userId: string): Promise<string> {
    return this.createLinkToken('u', { userId });
  }

  async unlinkUser(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { telegramChatId: null },
    });
  }

  /** Avisa a un usuario por Telegram si lo vinculó. Nunca lanza. */
  async notifyUser(userId: string, text: string): Promise<void> {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { telegramChatId: true, isActive: true },
      });
      if (!user?.telegramChatId || !user.isActive) return;
      await this.sendMessage(user.telegramChatId, text);
    } catch (e) {
      this.logger.warn(`Telegram notifyUser error: ${(e as Error).message}`);
    }
  }

  getBotUsername(): string {
    return this.config.get<string>('TELEGRAM_BOT_USERNAME') ?? '';
  }

  // Telegram reenvía este mismo valor en el header X-Telegram-Bot-Api-Secret-Token
  // en cada request al webhook si se configuró vía setWebhook({secret_token}).
  // Sin esto, POST /telegram/webhook queda abierto a cualquiera en internet.
  verifyWebhookSecret(receivedSecret: string | undefined): boolean {
    const expected = this.config.get<string>('TELEGRAM_WEBHOOK_SECRET');
    // Fail-closed: sin secret configurado, no se acepta ningún webhook — más
    // seguro que aceptar todo por defecto solo porque el operador no lo configuró.
    if (!expected) return false;
    return receivedSecret === expected;
  }

  // ─── Process /start payload from webhook ─────────────────────────────────────

  async processStart(chatId: string, startPayload: string): Promise<string> {
    if (!/^[cu]_[0-9a-f]{32}$/.test(startPayload)) {
      return '❌ El enlace es inválido. Genera uno nuevo desde WorkPlace.';
    }
    const key = `telegram:link:${startPayload}`;
    const raw = await this.redis.get(key);
    if (!raw) {
      return '❌ El enlace venció o ya se usó. Genera uno nuevo desde WorkPlace.';
    }
    await this.redis.del(key);
    const payload = JSON.parse(raw) as {
      customerId?: string;
      commerceId?: string;
      userId?: string;
    };

    if (payload.userId) {
      const user = await this.prisma.user.findUnique({
        where: { id: payload.userId },
        select: { firstName: true },
      });
      if (!user) return '❌ No se encontró tu cuenta.';
      // Un chat solo puede estar vinculado a una cuenta (telegramChatId @unique).
      await this.prisma.user.updateMany({
        where: { telegramChatId: String(chatId), NOT: { id: payload.userId } },
        data: { telegramChatId: null },
      });
      await this.prisma.user.update({
        where: { id: payload.userId },
        data: { telegramChatId: String(chatId) },
      });
      return `✅ ¡Hola ${user.firstName}! Recibirás aquí los avisos importantes de WorkPlace (pedidos nuevos, pagos reportados) aunque no tengas la app abierta.`;
    }

    const customer = await this.prisma.customer.findFirst({
      where: { id: payload.customerId, commerceId: payload.commerceId },
      include: { commerce: { select: { name: true } } },
    });
    if (!customer) return '❌ No se encontró el cliente.';
    await this.prisma.customer.update({
      where: { id: customer.id },
      data: { telegramChatId: String(chatId) },
    });
    return `✅ ¡Hola ${customer.name}! Tu cuenta ha sido vinculada a <b>${customer.commerce.name}</b>. Recibirás notificaciones de tus pedidos aquí.`;
  }
}
