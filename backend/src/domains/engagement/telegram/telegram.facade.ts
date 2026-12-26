/**
 * Contrato público del bot para otros dominios: permiten registrar un manejador
 * de mensajes de texto libre (p. ej. la búsqueda) sin que Telegram importe
 * esos dominios (evita ciclos de módulos y imports cruzados).
 */
export const TELEGRAM_BOT_FACADE = Symbol('TELEGRAM_BOT_FACADE');

export type TelegramTextHandler = (
  chatId: string,
  text: string
) => Promise<string | null>;

export interface TelegramBotFacade {
  /** El primer manejador que devuelva texto responde; null = no es para mí. */
  registerTextHandler(handler: TelegramTextHandler): void;
}
