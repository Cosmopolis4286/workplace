import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { appConfig } from '../../../config/app-config';
import {
  TELEGRAM_BOT_FACADE,
  TelegramBotFacade,
} from '../../engagement/telegram/telegram.facade';
import { SearchService, SearchSuggestion } from './search.service';

const MAX_QUERY = 80;
const MAX_PER_TAB = 3;
const TAB_LABEL: Record<SearchSuggestion['tab'], string> = {
  productos: '🛒 Productos',
  servicios: '🛠️ Servicios',
  empleos: '💼 Empleos',
};

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Una línea por resultado: nombre, quién lo ofrece y precio. */
export function formatSuggestion(s: SearchSuggestion): string {
  const parts = [`• <b>${escapeHtml(s.title)}</b>`];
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

export function formatSearchReply(
  query: string,
  suggestions: SearchSuggestion[],
  webUrl: string
): string {
  if (!suggestions.length) {
    return `No encontré resultados para «${escapeHtml(query)}». Prueba con otra palabra (por ejemplo: <i>comida</i>, <i>moto</i>, <i>plomero</i>).`;
  }
  const blocks: string[] = [];
  for (const tab of ['productos', 'servicios', 'empleos'] as const) {
    const rows = suggestions.filter((s) => s.tab === tab).slice(0, MAX_PER_TAB);
    if (rows.length) {
      blocks.push(
        `${TAB_LABEL[tab]}\n${rows.map(formatSuggestion).join('\n')}`
      );
    }
  }
  const link = `${webUrl}/search?q=${encodeURIComponent(query)}`;
  return `🔎 Resultados para «${escapeHtml(query)}»\n\n${blocks.join('\n\n')}\n\nVer todo y pedir: ${link}`;
}

/**
 * Búsqueda por Telegram: cualquier texto libre que le escribas al bot se
 * busca igual que en /search. Solo lee datos públicos; no crea pedidos.
 */
@Injectable()
export class TelegramSearchBot implements OnModuleInit {
  constructor(
    private readonly search: SearchService,
    @Inject(TELEGRAM_BOT_FACADE) private readonly bot: TelegramBotFacade
  ) {}

  onModuleInit(): void {
    this.bot.registerTextHandler((_chatId, text) => this.handle(text));
  }

  async handle(text: string): Promise<string | null> {
    const query = text.replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY);
    if (query.length < 2) {
      return 'Escribe al menos 2 letras de lo que buscas (por ejemplo: <i>pollo</i>).';
    }
    const result = await this.search.suggest(query);
    return formatSearchReply(
      query,
      result.suggestions,
      appConfig.frontendUrl()
    );
  }
}
