import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { countStamps, programFrom, progressFrom } from './loyalty.util';

const MAX_CARDS = 20;

/** Lectura de las tarjetas de sellos de una persona (el canje vive en CatalogService.createOrder). */
@Injectable()
export class LoyaltyService {
  constructor(private readonly prisma: PrismaService) {}

  /** Programa de una tienda y el avance de esta persona (enabled=false si no hay programa). */
  async getStoreCard(userId: string, commerceId: string) {
    const settings = await this.prisma.commerceSettings.findUnique({
      where: { commerceId },
      select: {
        loyaltyEnabled: true,
        loyaltyStampsRequired: true,
        loyaltyReward: true,
      },
    });
    const program = programFrom(settings);
    if (!program) return { enabled: false as const };
    const stamps = await countStamps(this.prisma, userId, commerceId);
    return {
      enabled: true as const,
      commerceId,
      reward: program.reward,
      ...progressFrom(stamps, program.required),
    };
  }

  /** Tarjetas de las tiendas donde la persona ya compró y que tienen programa. */
  async getMyCards(userId: string) {
    const bought = await this.prisma.catalogOrder.groupBy({
      by: ['commerceId'],
      where: { requesterId: userId, status: 'CLOSED' },
    });
    if (bought.length === 0) return { data: [] };
    const commerces = await this.prisma.commerce.findMany({
      where: {
        id: { in: bought.map((b) => b.commerceId) },
        isPublic: true,
        user: { isActive: true },
        settings: { is: { loyaltyEnabled: true } },
      },
      select: {
        id: true,
        name: true,
        slug: true,
        settings: {
          select: {
            loyaltyEnabled: true,
            loyaltyStampsRequired: true,
            loyaltyReward: true,
          },
        },
      },
      take: MAX_CARDS,
    });
    const cards = [];
    for (const c of commerces) {
      const program = programFrom(c.settings);
      if (!program) continue;
      const stamps = await countStamps(this.prisma, userId, c.id);
      cards.push({
        commerceId: c.id,
        commerceName: c.name,
        slug: c.slug,
        reward: program.reward,
        ...progressFrom(stamps, program.required),
      });
    }
    cards.sort((a, b) => b.stamps / b.required - a.stamps / a.required);
    return { data: cards };
  }
}
