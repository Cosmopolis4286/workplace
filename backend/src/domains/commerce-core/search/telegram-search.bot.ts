import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { appConfig } from '../../../config/app-config';
import { RedisService } from '../../../redis/redis.service';
import {
  TELEGRAM_BOT_FACADE,
  TelegramBotFacade,
  TelegramButton,
  TelegramReply,
} from '../../engagement/telegram/telegram.facade';
import { SearchService, SearchSuggestion } from './search.service';
import { TelegramOrderFlow, searchListKey } from './telegram-order.flow';
import { TelegramServiceFlow } from './telegram-service.flow';

const MAX_QUERY = 80;
const MAX_PER_TAB = 3;
const SEARCH_LIST_TTL_SECONDS = 15 * 60;
const TAB_LABEL: Record<SearchSuggestion['tab'], string> = {
  productos: '🛒 Productos',
  servicios: '🛠️ Servicios',
  empleos: '💼 Empleos',
};

export const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Una línea por resultado: nombre, quién lo ofrece y precio. `n` numera los pedibles. */
export function formatSuggestion(s: SearchSuggestion, n?: number): string {
  const parts = [`${n ? `${n}.` : '•'} <b>${escapeHtml(s.title)}</b>`];
  if (s.providerName) parts.push(`— ${escapeHtml(s.providerName)}`);
  if (s.tab === 'empleos') {
    if (s.salaryMin != null) {
      const max = s.salaryMax != null ? `–${s.salaryMax}` : '+';
      parts.push(
        `· ${s.salaryMin}${max} ${escapeHtml(s.salaryCurrency ?? '')}`
      );
    }
  } else if (s.price != null) {
    parts.push(`· $${s.price.toFixed(2)}`);
  }
  if (s.nearYou) parts.push('📍');
  return parts.join(' ').trim();
}

/** Texto de respuesta y los ids de producto numerados (en orden) para poder pedirlos. */
export function formatSearchReply(
  query: string,
  suggestions: SearchSuggestion[],
  webUrl: string
): { text: string; productIds: string[]; buttons: TelegramButton[][] } {
  if (!suggestions.length) {
    return {
      text: `No encontré resultados para «${escapeHtml(query)}». Prueba con otra palabra (por ejemplo: <i>comida</i>, <i>moto</i>, <i>plomero</i>).`,
      productIds: [],
      buttons: [],
    };
  }
  const productIds: string[] = [];
  const blocks: string[] = [];
  for (const tab of ['productos', 'servicios', 'empleos'] as const) {
    const rows = suggestions.filter((s) => s.tab === tab).slice(0, MAX_PER_TAB);
    if (!rows.length) continue;
    const lines = rows.map((s) => {
      if (tab !== 'productos') return formatSuggestion(s);
      productIds.push(s.id);
      return formatSuggestion(s, productIds.length);
    });
    blocks.push(`${TAB_LABEL[tab]}\n${lines.join('\n')}`);
  }
  const serviceRows = suggestions
    .filter((s) => s.tab === 'servicios')
    .slice(0, MAX_PER_TAB);
  const link = `${webUrl}/search?q=${encodeURIComponent(query)}`;
  const order = productIds.length
    ? `\n\n👉 Para pedir un producto, toca su botón o responde con su número (por ejemplo: <b>1</b>).`
    : '';
  const request = serviceRows.length
    ? `\n\n🛠️ Para solicitar un servicio, toca su botón.`
    : '';
  // Un botón «Pedir N» por producto, de a tres por fila; el id va en el botón
  // para que apunte siempre a este resultado aunque busquen otra cosa después.
  const orderable = productIds
    .map((id, i) => ({ text: `🛒 Pedir ${i + 1}`, data: `o:p:${id}` }))
    .filter((b) => b.data.length <= 64);
  const buttons: TelegramButton[][] = [];
  for (let i = 0; i < orderable.length; i += 3) {
    buttons.push(orderable.slice(i, i + 3));
  }
  // Un botón por servicio (el id va en el botón, como en los productos).
  for (const row of serviceRows) {
    const data = `s:p:${row.id}`;
    if (data.length > 64) continue;
    buttons.push([{ text: `🛠️ ${row.title.slice(0, 28)}`, data }]);
  }
  return {
    text: `🔎 Resultados para «${escapeHtml(query)}»\n\n${blocks.join('\n\n')}${order}${request}\n\nVer todo: ${link}`,
    productIds,
    buttons,
  };
}

/**
 * Búsqueda y pedidos por Telegram: el texto libre se busca igual que en
 * /search; si hay un pedido en curso o el mensaje es el número de un
 * resultado, lo atiende el flujo de pedido (requiere cuenta vinculada).
 */
@Injectable()
export class TelegramSearchBot implements OnModuleInit {
  constructor(
    private readonly search: SearchService,
    private readonly orders: TelegramOrderFlow,
    private readonly serviceRequests: TelegramServiceFlow,
    private readonly redis: RedisService,
    @Inject(TELEGRAM_BOT_FACADE) private readonly bot: TelegramBotFacade
  ) {}

  onModuleInit(): void {
    this.bot.registerTextHandler((chatId, text) => this.handle(text, chatId));
    this.bot.registerCallbackHandler(
      async (chatId, data) =>
        (await this.serviceRequests.handleCallback(chatId, data)) ??
        this.orders.handleCallback(chatId, data)
    );
  }

  async handle(text: string, chatId: string): Promise<TelegramReply | null> {
    // Una solicitud de servicio en curso tiene prioridad sobre el resto.
    const fromService = await this.serviceRequests.handle(chatId, text);
    if (fromService) return fromService;
    const fromOrder = await this.orders.handle(chatId, text);
    if (fromOrder) return fromOrder;

    const query = text.replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY);
    if (query.length < 2) {
      return 'Escribe al menos 2 letras de lo que buscas (por ejemplo: <i>pollo</i>).';
    }
    const result = await this.search.suggest(query);
    const reply = formatSearchReply(
      query,
      result.suggestions,
      appConfig.frontendUrl()
    );
    // La lista numerada reemplaza a la anterior: «1» siempre se refiere a la última.
    if (reply.productIds.length) {
      await this.redis.setex(
        searchListKey(chatId),
        SEARCH_LIST_TTL_SECONDS,
        JSON.stringify(reply.productIds)
      );
    } else {
      await this.redis.del(searchListKey(chatId));
    }
    return reply.buttons.length
      ? { text: reply.text, buttons: reply.buttons }
      : reply.text;
  }
}
