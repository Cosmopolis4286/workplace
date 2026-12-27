/**
 * Contrato público del bot para otros dominios: permiten registrar manejadores
 * de texto libre y de botones (p. ej. la búsqueda y el pedido) sin que
 * Telegram importe esos dominios (evita ciclos de módulos e imports cruzados).
 */
export const TELEGRAM_BOT_FACADE = Symbol('TELEGRAM_BOT_FACADE');

/** Botón en línea: `data` vuelve al manejador al tocarlo (máx. 64 bytes en Telegram). */
export interface TelegramButton {
  text: string;
  data: string;
}

/** Texto solo, o texto con filas de botones en línea. */
export type TelegramReply =
  string | { text: string; buttons?: TelegramButton[][] };

export type TelegramTextHandler = (
  chatId: string,
  text: string
) => Promise<TelegramReply | null>;

export type TelegramCallbackHandler = (
  chatId: string,
  data: string
) => Promise<TelegramReply | null>;

export interface TelegramBotFacade {
  /** El primer manejador que devuelva respuesta responde; null = no es para mí. */
  registerTextHandler(handler: TelegramTextHandler): void;
  /** Igual, para los botones (`data` del botón tocado). */
  registerCallbackHandler(handler: TelegramCallbackHandler): void;
}

/** Envío de mensajes a un chat o canal (para tareas programadas de otros dominios). */
export const TELEGRAM_SENDER_FACADE = Symbol('TELEGRAM_SENDER_FACADE');

export interface TelegramSenderFacade {
  /** true si Telegram aceptó el mensaje; nunca lanza. */
  postMessage(chatId: string, text: string): Promise<boolean>;
}
