import { Inject, Injectable, Logger } from '@nestjs/common';
import { NotificationType } from '@prisma/client';
import { randomInt } from 'crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  NOTIFICATIONS_FACADE,
  type NotificationsFacade,
} from '../../engagement/notifications/notifications.facade';

// Sin 0/O/1/I/L: el código se dicta por teléfono y se escribe a mano.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;

export function generateReferralCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += ALPHABET[randomInt(ALPHABET.length)];
  }
  return code;
}

export function normalizeReferralCode(raw: string | undefined | null): string {
  return (raw ?? '').trim().toUpperCase();
}

@Injectable()
export class ReferralsService {
  private readonly logger = new Logger(ReferralsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATIONS_FACADE)
    private readonly notifications: NotificationsFacade
  ) {}

  /** Código del usuario (se crea la primera vez que lo pide) y sus invitados. */
  async getMine(userId: string) {
    const code = await this.ensureCode(userId);
    const [count, recent] = await Promise.all([
      this.prisma.referral.count({ where: { referrerId: userId } }),
      this.prisma.referral.findMany({
        where: { referrerId: userId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          createdAt: true,
          referred: { select: { firstName: true } },
        },
      }),
    ]);
    return {
      code,
      invitedCount: count,
      recent: recent.map((r) => ({
        firstName: r.referred.firstName,
        joinedAt: r.createdAt,
      })),
    };
  }

  private async ensureCode(userId: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { referralCode: true },
    });
    if (user?.referralCode) return user.referralCode;
    // Colisión improbable (31^8); se reintenta por si acaso.
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateReferralCode();
      try {
        const updated = await this.prisma.user.update({
          where: { id: userId },
          data: { referralCode: code },
          select: { referralCode: true },
        });
        return updated.referralCode as string;
      } catch (err: any) {
        if (err?.code !== 'P2002') throw err;
      }
    }
    throw new Error('No se pudo generar el código de invitación');
  }

  /**
   * Registra que `newUserId` llegó con un código. Nunca rompe el registro: un
   * código inválido o un fallo aquí simplemente no cuenta como invitación.
   */
  async attach(newUserId: string, rawCode?: string | null): Promise<boolean> {
    const code = normalizeReferralCode(rawCode);
    if (!code) return false;
    try {
      const referrer = await this.prisma.user.findUnique({
        where: { referralCode: code },
        select: { id: true },
      });
      if (!referrer || referrer.id === newUserId) return false;
      await this.prisma.referral.create({
        data: { referrerId: referrer.id, referredId: newUserId },
      });
      const newUser = await this.prisma.user.findUnique({
        where: { id: newUserId },
        select: { firstName: true },
      });
      await this.notifications
        .createForUser(referrer.id, {
          type: NotificationType.ACTIVITY,
          title: '🎉 Alguien se unió con tu invitación',
          message: `${newUser?.firstName ?? 'Una persona'} ya está en Workplace gracias a ti.`,
          link: '/invitar',
          metadata: { referral: true },
        })
        .catch(() => undefined);
      return true;
    } catch (err: any) {
      this.logger.warn(`No se pudo registrar la invitación: ${err?.message}`);
      return false;
    }
  }
}
