import { Inject, Injectable, Logger } from '@nestjs/common';
import { ProductStatus } from '@prisma/client';
import { appConfig } from '../../../config/app-config';
import { caracasYmd } from '../../../common/utils/caracas-date.util';
import { PrismaService } from '../../../prisma/prisma.service';
import { RedisService } from '../../../redis/redis.service';
import {
  TELEGRAM_SENDER_FACADE,
  type TelegramSenderFacade,
} from '../../engagement/telegram/telegram.facade';

const MAX_OFFERS = 8;
const MAX_LOTS = 5;
// Telegram limita un mensaje a 4096 caracteres; se deja margen.
const MAX_MESSAGE = 3800;
const LOCK_TTL_SECONDS = 36 * 60 * 60;

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const money = (n: number) => `$${n.toFixed(2)}`;
const dayMonth = (d: Date) =>
  new Intl.DateTimeFormat('es-VE', {
    timeZone: 'America/Caracas',
    day: '2-digit',
    month: '2-digit',
  }).format(d);

export interface DigestOffer {
  name: string;
  commerceName: string;
  price: number;
  compareAtPrice: number;
  offerEndsAt: Date | null;
}

export interface DigestLot {
  title: string;
  origin: string;
  cutoffAt: Date;
  deliveryAt: Date;
}

/** % de descuento redondeado; 0 si no es una oferta real (anterior ≤ actual). */
export function discountPct(price: number, compareAtPrice: number): number {
  if (!(compareAtPrice > price) || price < 0) return 0;
  return Math.round(((compareAtPrice - price) / compareAtPrice) * 100);
}

/** Arma el mensaje del canal; null si no hay nada que publicar. */
export function buildDigestMessage(
  offers: DigestOffer[],
  lots: DigestLot[],
  webUrl: string
): string | null {
  const real = offers
    .map((o) => ({ ...o, pct: discountPct(o.price, o.compareAtPrice) }))
    .filter((o) => o.pct > 0)
    .sort((a, b) => b.pct - a.pct)
    .slice(0, MAX_OFFERS);
  const openLots = lots.slice(0, MAX_LOTS);
  if (!real.length && !openLots.length) return null;

  const parts: string[] = ['📣 <b>Ofertas y lotes de hoy en la zona</b>'];
  if (real.length) {
    const lines = real.map((o) => {
      const until = o.offerEndsAt ? ` · hasta ${dayMonth(o.offerEndsAt)}` : '';
      return `• <b>${esc(o.name)}</b> — ${esc(o.commerceName)}: ${money(o.price)} (antes ${money(o.compareAtPrice)}, −${o.pct}%)${until}`;
    });
    parts.push(`🔥 <b>Ofertas</b>\n${lines.join('\n')}`);
  }
  if (openLots.length) {
    const lines = openLots.map(
      (l) =>
        `• <b>${esc(l.title)}</b> (${esc(l.origin)}) — reserva hasta ${dayMonth(l.cutoffAt)} · entrega ${dayMonth(l.deliveryAt)}`
    );
    parts.push(`📦 <b>Lotes abiertos</b>\n${lines.join('\n')}`);
  }
  parts.push(`👉 Ver y pedir: ${webUrl}/search\nLotes: ${webUrl}/lotes`);
  const text = parts.join('\n\n');
  return text.length > MAX_MESSAGE
    ? `${text.slice(0, MAX_MESSAGE - 1)}…`
    : text;
}

/**
 * Resumen diario de ofertas y lotes abiertos en un canal de Telegram de la
 * zona (`TELEGRAM_CHANNEL_ID`). Sin canal configurado no hace nada. Solo lee
 * datos públicos; un candado en Redis evita publicar dos veces el mismo día.
 */
@Injectable()
export class ChannelDigestService {
  private readonly logger = new Logger(ChannelDigestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    @Inject(TELEGRAM_SENDER_FACADE)
    private readonly telegram: TelegramSenderFacade
  ) {}

  async publishDaily(
    now = new Date()
  ): Promise<'disabled' | 'empty' | 'already' | 'sent' | 'failed'> {
    const channel = appConfig.telegramChannelId();
    if (!channel) return 'disabled';

    const text = await this.buildToday(now);
    if (!text) return 'empty';

    // El candado se toma antes de enviar: dos instancias a la vez no duplican.
    const lockKey = `telegram:channel:digest:${caracasYmd(now)}`;
    const claimed = await this.redis.setNx(lockKey, LOCK_TTL_SECONDS, '1');
    if (!claimed) return 'already';

    const ok = await this.telegram.postMessage(channel, text);
    if (!ok) {
      // Se libera para que el siguiente intento del día pueda reintentar.
      await this.redis.del(lockKey);
      this.logger.warn('No se pudo publicar el resumen en el canal');
      return 'failed';
    }
    return 'sent';
  }

  async buildToday(now = new Date()): Promise<string | null> {
    const [products, lots] = await Promise.all([
      this.prisma.product.findMany({
        where: {
          forSale: true,
          status: ProductStatus.AVAILABLE,
          compareAtPrice: { not: null },
          commerce: { isPublic: true, user: { isActive: true } },
          OR: [{ offerEndsAt: null }, { offerEndsAt: { gt: now } }],
        },
        select: {
          name: true,
          price: true,
          compareAtPrice: true,
          offerEndsAt: true,
          commerce: { select: { name: true } },
        },
        take: 100,
      }),
      this.prisma.preorderLot.findMany({
        where: { status: 'OPEN', cutoffAt: { gt: now } },
        select: { title: true, origin: true, cutoffAt: true, deliveryAt: true },
        orderBy: { cutoffAt: 'asc' },
        take: MAX_LOTS,
      }),
    ]);
    const offers: DigestOffer[] = products.map((p) => ({
      name: p.name,
      commerceName: p.commerce.name,
      price: Number(p.price),
      compareAtPrice: Number(p.compareAtPrice),
      offerEndsAt: p.offerEndsAt,
    }));
    return buildDigestMessage(offers, lots, appConfig.frontendUrl());
  }
}
