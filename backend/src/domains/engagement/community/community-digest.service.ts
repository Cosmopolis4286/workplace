import { Inject, Injectable, Logger } from '@nestjs/common';
import { CommunityPostStatus } from '@prisma/client';
import { appConfig } from '../../../config/app-config';
import { caracasYmd } from '../../../common/utils/caracas-date.util';
import { PrismaService } from '../../../prisma/prisma.service';
import { RedisService } from '../../../redis/redis.service';
import {
  TELEGRAM_SENDER_FACADE,
  type TelegramSenderFacade,
} from '../telegram/telegram.facade';
import { COMMUNITY_SETTING_KEY } from './community.service';
import { publicName } from './community.util';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_TOP = 5;
const MAX_HELPERS = 3;
const MAX_MESSAGE = 3800;
const LOCK_TTL_SECONDS = 8 * 24 * 60 * 60;

const plural = (n: number, one: string, many: string): string =>
  `${n} ${n === 1 ? one : many}`;
const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export interface WeeklyDigestData {
  posts: number;
  resolved: number;
  replies: number;
  top: { id: string; title: string; replies: number }[];
  helpers: { name: string; count: number }[];
}

/** Arma el resumen semanal; null si no pasó nada que contar. */
export function buildWeeklyMessage(
  data: WeeklyDigestData,
  webUrl: string
): string | null {
  if (!data.posts && !data.replies) return null;
  const parts: string[] = ['🏘️ <b>Nexo: la semana en tu zona</b>'];
  parts.push(
    `${plural(data.posts, 'publicación', 'publicaciones')} · ${plural(data.resolved, 'resuelta', 'resueltas')} · ${plural(data.replies, 'respuesta', 'respuestas')} de vecinos`
  );
  if (data.top.length) {
    parts.push(
      `🔥 <b>Lo más movido</b>\n${data.top
        .slice(0, MAX_TOP)
        .map(
          (t) =>
            `• <a href="${webUrl}/nexo/${t.id}">${esc(t.title)}</a> (${t.replies})`
        )
        .join('\n')}`
    );
  }
  if (data.helpers.length) {
    parts.push(
      `🤝 <b>Vecinos que ayudaron</b>\n${data.helpers
        .slice(0, MAX_HELPERS)
        .map(
          (h) =>
            `• ${esc(h.name)}: ${h.count} ${h.count === 1 ? 'vez' : 'veces'}`
        )
        .join('\n')}`
    );
  }
  parts.push(`👉 Publica o responde: ${webUrl}/nexo`);
  const text = parts.join('\n\n');
  return text.length > MAX_MESSAGE
    ? `${text.slice(0, MAX_MESSAGE - 1)}…`
    : text;
}

/**
 * Resumen semanal de Nexo en el canal de Telegram de la zona
 * (`TELEGRAM_CHANNEL_ID`, el mismo del resumen diario). Sin canal o con Nexo
 * apagado no hace nada; un candado en Redis evita publicarlo dos veces.
 */
@Injectable()
export class CommunityDigestService {
  private readonly logger = new Logger(CommunityDigestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    @Inject(TELEGRAM_SENDER_FACADE)
    private readonly telegram: TelegramSenderFacade
  ) {}

  async publishWeekly(
    now = new Date()
  ): Promise<'disabled' | 'empty' | 'already' | 'sent' | 'failed'> {
    const channel = appConfig.telegramChannelId();
    if (!channel) return 'disabled';
    const setting = await this.prisma.platformSetting.findUnique({
      where: { key: COMMUNITY_SETTING_KEY },
      select: { value: true },
    });
    if (setting?.value !== true) return 'disabled';

    const text = buildWeeklyMessage(
      await this.collect(now),
      appConfig.frontendUrl()
    );
    if (!text) return 'empty';

    const lockKey = `telegram:channel:community-digest:${caracasYmd(now)}`;
    const claimed = await this.redis.setNx(lockKey, LOCK_TTL_SECONDS, '1');
    if (!claimed) return 'already';

    const ok = await this.telegram.postMessage(channel, text);
    if (!ok) {
      await this.redis.del(lockKey);
      this.logger.warn('No se pudo publicar el resumen semanal de Nexo');
      return 'failed';
    }
    return 'sent';
  }

  async collect(now = new Date()): Promise<WeeklyDigestData> {
    const since = new Date(now.getTime() - WEEK_MS);
    const [posts, resolved, replies, top, helperRows] = await Promise.all([
      this.prisma.communityPost.count({
        where: { createdAt: { gt: since }, status: { not: 'REMOVED' } },
      }),
      this.prisma.communityPost.count({
        where: { updatedAt: { gt: since }, status: 'RESOLVED' },
      }),
      this.prisma.communityComment.count({
        where: { createdAt: { gt: since }, hidden: false },
      }),
      this.prisma.communityPost.findMany({
        where: {
          status: CommunityPostStatus.OPEN,
          expiresAt: { gt: now },
          createdAt: { gt: since },
        },
        select: {
          id: true,
          title: true,
          _count: { select: { comments: { where: { hidden: false } } } },
        },
        orderBy: { comments: { _count: 'desc' } },
        take: MAX_TOP,
      }),
      this.prisma.communityComment.groupBy({
        by: ['authorId'],
        where: { helpful: true, createdAt: { gt: since } },
        _count: { _all: true },
        orderBy: { _count: { authorId: 'desc' } },
        take: MAX_HELPERS,
      }),
    ]);
    const users = helperRows.length
      ? await this.prisma.user.findMany({
          where: { id: { in: helperRows.map((h) => h.authorId) } },
          select: { id: true, firstName: true },
        })
      : [];
    return {
      posts,
      resolved,
      replies,
      top: top
        .filter((t) => t._count.comments > 0)
        .map((t) => ({ id: t.id, title: t.title, replies: t._count.comments })),
      helpers: helperRows.map((h) => ({
        name: publicName(users.find((u) => u.id === h.authorId)?.firstName),
        count: h._count._all,
      })),
    };
  }
}
