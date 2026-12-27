import { Prisma } from '@prisma/client';

export const LOYALTY_DEFAULT_STAMPS = 10;
export const LOYALTY_MIN_STAMPS = 3;
export const LOYALTY_MAX_STAMPS = 30;
export const LOYALTY_REWARD_MAX_LENGTH = 80;

export interface LoyaltyProgram {
  required: number;
  reward: string;
}

type LoyaltyDb = Pick<
  Prisma.TransactionClient,
  'loyaltyRedemption' | 'catalogOrder'
>;

/** Programa del comercio, o null si está apagado o no define premio. */
export function programFrom(
  settings: {
    loyaltyEnabled?: boolean | null;
    loyaltyStampsRequired?: number | null;
    loyaltyReward?: string | null;
  } | null
): LoyaltyProgram | null {
  const reward = settings?.loyaltyReward?.trim();
  if (!settings?.loyaltyEnabled || !reward) return null;
  const required = Math.min(
    LOYALTY_MAX_STAMPS,
    Math.max(
      LOYALTY_MIN_STAMPS,
      Math.trunc(settings.loyaltyStampsRequired ?? LOYALTY_DEFAULT_STAMPS)
    )
  );
  return { required, reward };
}

/** Sellos juntados (nunca más que los requeridos) y qué falta. */
export function progressFrom(stamps: number, required: number) {
  const earned = Math.max(0, Math.floor(stamps));
  return {
    stamps: Math.min(earned, required),
    required,
    remaining: Math.max(0, required - earned),
    canRedeem: earned >= required,
  };
}

/**
 * Sellos de una persona en una tienda: pedidos de catálogo completados desde su
 * último canje vigente. Un canje cuyo pedido se canceló no cuenta (el premio
 * vuelve), y el pedido en que se canjeó el premio no suma sello.
 */
export async function countStamps(
  db: LoyaltyDb,
  userId: string,
  commerceId: string
): Promise<number> {
  const last = await db.loyaltyRedemption.findFirst({
    where: { userId, commerceId, order: { status: { not: 'CANCELLED' } } },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  return db.catalogOrder.count({
    where: {
      requesterId: userId,
      commerceId,
      status: 'CLOSED',
      loyaltyRedemption: null,
      ...(last
        ? {
            OR: [
              { statusUpdatedAt: { gt: last.createdAt } },
              { statusUpdatedAt: null, createdAt: { gt: last.createdAt } },
            ],
          }
        : {}),
    },
  });
}

/** Número del próximo canje (máximo + 1, incluidos los anulados: el índice es único). */
export async function nextRedemptionCycle(
  db: LoyaltyDb,
  userId: string,
  commerceId: string
): Promise<number> {
  const last = await db.loyaltyRedemption.findFirst({
    where: { userId, commerceId },
    orderBy: { cycle: 'desc' },
    select: { cycle: true },
  });
  return (last?.cycle ?? 0) + 1;
}
