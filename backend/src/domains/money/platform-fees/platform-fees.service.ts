import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FeeTransactionType, FeePayer, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  div,
  mul,
  RATE_SCALE,
  round,
  toNumber,
  type MoneyInput,
} from '../../../common/money/money';
import { SellerBillingService } from '../seller-billing/seller-billing.service';
import { PlatformFeesFacade, FeeConfig } from './platform-fees.facade';

export type { FeeConfig };

export interface UpsertRateDto {
  rate: number;
  payer: FeePayer;
}

export interface CreateOverrideDto {
  type: FeeTransactionType;
  rate: number;
  payer?: FeePayer;
  planId?: string;
  userId?: string;
}

/** Plan fundador: primeros negocios del municipio, 0 % de comisión por 3 meses. */
export const FOUNDER_LIMIT = 50;
export const FOUNDER_DAYS = 90;
const FOUNDER_TYPES: FeeTransactionType[] = [
  'ORDER',
  'SERVICE_REQUEST',
  'RIDE',
  'GROUP_BUYING',
  'CATALOG_ORDER',
];

@Injectable()
export class PlatformFeesService implements PlatformFeesFacade {
  constructor(
    private readonly prisma: PrismaService,
    private readonly billing: SellerBillingService
  ) {}

  // ─── Resolución de la tasa efectiva ──────────────────────────────────────────
  // Prioridad: override por userId > override por planId > tasa global activa.
  // Devuelve null si no hay ninguna tasa configurada (no se cobra nada).
  // El payer de un override puede venir vacío (hereda de la tasa global); si
  // tampoco hay tasa global, el override igual aplica con el único payer que
  // tenga sentido en ese momento — nunca se descarta silenciosamente.
  async resolveFeeConfig(
    type: FeeTransactionType,
    userId?: string
  ): Promise<FeeConfig | null> {
    const global = await this.getGlobalRate(type);
    const now = new Date();
    const notExpired = [{ expiresAt: null }, { expiresAt: { gt: now } }];

    if (userId) {
      const userOverride = await this.prisma.platformFeeOverride.findFirst({
        where: { type, userId, isActive: true, OR: notExpired },
      });
      if (userOverride) {
        return {
          rate: toNumber(userOverride.rate, RATE_SCALE),
          payer: userOverride.payer ?? global?.payer ?? 'PROVIDER',
        };
      }

      const subscription = await this.prisma.subscription.findFirst({
        where: { userId, status: { in: ['ACTIVE', 'TRIAL'] } },
        orderBy: { createdAt: 'desc' },
        select: { planId: true },
      });
      if (subscription) {
        const planOverride = await this.prisma.platformFeeOverride.findFirst({
          where: {
            type,
            planId: subscription.planId,
            isActive: true,
            OR: notExpired,
          },
        });
        if (planOverride) {
          return {
            rate: toNumber(planOverride.rate, RATE_SCALE),
            payer: planOverride.payer ?? global?.payer ?? 'PROVIDER',
          };
        }
      }
    }

    return global
      ? { rate: toNumber(global.rate, RATE_SCALE), payer: global.payer }
      : null;
  }

  private async getGlobalRate(type: FeeTransactionType) {
    return this.prisma.platformFeeRate.findFirst({
      where: { type, isActive: true },
    });
  }

  // Decimal + HALF_UP al centavo: con Float, 1.45 × 10% daba 0.14 en vez de
  // 0.15 (0.145 se guarda como 0.14499…).
  calculateFee(
    baseAmount: MoneyInput,
    config: FeeConfig
  ): { feeAmount: number } {
    const feeAmount = round(mul(baseAmount, div(config.rate, 100)));
    return { feeAmount: toNumber(feeAmount) };
  }

  // Comisión a cargo del proveedor/comercio/conductor (payer=PROVIDER). Ya no
  // se debita de su billetera: se registra en su estado de cuenta semanal
  // (SellerBillingService), que paga directo a la plataforma. Con
  // `collected` la comisión ya se retuvo de una garantía (escrow) al
  // liberarla y no se vuelve a facturar.
  async chargeProviderFee(
    type: FeeTransactionType,
    userId: string,
    feeAmount: number,
    reference: string,
    metadata: Record<string, unknown>,
    options?: { collected?: boolean }
  ) {
    if (feeAmount <= 0) return null;
    const input = {
      type,
      sellerUserId: userId,
      amount: feeAmount,
      reference,
      metadata,
      collected: options?.collected,
    };
    return this.billing.recordCharge(input);
  }

  async chargeProviderFeeInTransaction(
    type: FeeTransactionType,
    userId: string,
    feeAmount: number,
    reference: string,
    metadata: Record<string, unknown>,
    options: { tx: Prisma.TransactionClient; collected?: boolean }
  ) {
    if (feeAmount <= 0) return { charge: null, created: false };

    return this.billing.recordChargeInTransaction(
      {
        type,
        sellerUserId: userId,
        amount: feeAmount,
        reference,
        metadata,
        collected: options.collected,
      },
      options.tx
    );
  }

  async notifyProviderFee(input: {
    type: FeeTransactionType;
    userId: string;
    feeAmount: number;
    collected?: boolean;
  }): Promise<void> {
    await this.billing.notifyChargeRecorded({
      type: input.type,
      sellerUserId: input.userId,
      amount: input.feeAmount,
      collected: input.collected,
    });
  }

  // ─── Administración (SUPERADMIN) ─────────────────────────────────────────────

  async getRates() {
    return this.prisma.platformFeeRate.findMany({
      where: { isActive: true },
      orderBy: { type: 'asc' },
    });
  }

  async getPublicRates() {
    // Solo se expone lo que afecta el precio visible al cliente.
    return this.prisma.platformFeeRate.findMany({
      where: { isActive: true, payer: 'CLIENT' },
      select: { type: true, rate: true },
    });
  }

  async upsertRate(
    type: FeeTransactionType,
    dto: UpsertRateDto,
    adminId: string
  ) {
    const existing = await this.prisma.platformFeeRate.findFirst({
      where: { type, isActive: true },
    });
    if (existing) {
      return this.prisma.platformFeeRate.update({
        where: { id: existing.id },
        data: { rate: dto.rate, payer: dto.payer, updatedById: adminId },
      });
    }
    return this.prisma.platformFeeRate.create({
      data: { type, rate: dto.rate, payer: dto.payer, updatedById: adminId },
    });
  }

  async getOverrides() {
    return this.prisma.platformFeeOverride.findMany({
      where: { isActive: true },
      include: {
        plan: { select: { id: true, name: true } },
        user: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createOverride(dto: CreateOverrideDto) {
    if (!dto.planId && !dto.userId) {
      throw new NotFoundException(
        'Debe especificar un plan o un usuario para el override'
      );
    }
    return this.prisma.platformFeeOverride.create({
      data: {
        type: dto.type,
        rate: dto.rate,
        payer: dto.payer,
        planId: dto.planId,
        userId: dto.userId,
      },
    });
  }

  // ─── Plan fundador ───────────────────────────────────────────────────────────

  /** Estado del plan fundador de un usuario (null si no es fundador vigente). */
  async getFounderStatus(userId: string) {
    const row = await this.prisma.platformFeeOverride.findFirst({
      where: {
        userId,
        isFounder: true,
        isActive: true,
        expiresAt: { gt: new Date() },
      },
      orderBy: { expiresAt: 'desc' },
      select: { expiresAt: true, rate: true },
    });
    if (!row?.expiresAt) return { isFounder: false as const };
    return {
      isFounder: true as const,
      expiresAt: row.expiresAt,
      rate: toNumber(row.rate, RATE_SCALE),
    };
  }

  async listFounders() {
    const [rows, used] = await Promise.all([
      this.prisma.platformFeeOverride.findMany({
        where: { isFounder: true, isActive: true },
        distinct: ['userId'],
        orderBy: { createdAt: 'asc' },
        include: {
          user: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
      }),
      this.countFounders(),
    ]);
    return { limit: FOUNDER_LIMIT, used, founders: rows };
  }

  private async countFounders() {
    const rows = await this.prisma.platformFeeOverride.findMany({
      where: { isFounder: true, isActive: true },
      distinct: ['userId'],
      select: { userId: true },
    });
    return rows.length;
  }

  /**
   * Otorga el plan fundador: 0 % de comisión en todos los tipos durante
   * FOUNDER_DAYS. Cupo máximo FOUNDER_LIMIT y uno por usuario (no se renueva).
   */
  async grantFounder(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');

    const already = await this.prisma.platformFeeOverride.findFirst({
      where: { userId, isFounder: true },
      select: { id: true },
    });
    if (already) {
      throw new ConflictException('Este usuario ya tuvo el plan fundador');
    }
    if ((await this.countFounders()) >= FOUNDER_LIMIT) {
      throw new ConflictException(
        `El plan fundador ya tiene sus ${FOUNDER_LIMIT} cupos ocupados`
      );
    }

    const expiresAt = new Date(Date.now() + FOUNDER_DAYS * 86_400_000);
    await this.prisma.$transaction(
      FOUNDER_TYPES.map((type) =>
        this.prisma.platformFeeOverride.create({
          data: { type, rate: 0, userId, isFounder: true, expiresAt },
        })
      )
    );
    return { userId, expiresAt, rate: 0 };
  }

  async deleteOverride(id: string) {
    await this.prisma.platformFeeOverride.update({
      where: { id },
      data: { isActive: false },
    });
  }
}
