import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ProductStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { CommerceResolverService } from '../../../common/commerce-resolver/commerce-resolver.service';
import {
  FEATURE_GRANTS_FACADE,
  type FeatureGrantsFacade,
} from '../../money/feature-grants/feature-grants.facade';
import {
  InsufficientUsageCreditsError,
  USAGE_CREDITS_FACADE,
  type UsageCreditsFacade,
} from '../../money/usage-credits/usage-credits.facade';
import {
  SPONSORED_SLOT_CREDITS_PER_DAY,
  SPONSORED_SLOT_DAY_OPTIONS,
  SPONSORED_SLOT_FEATURE_KEY,
  SPONSORED_SLOT_MAX_ACTIVE,
} from '../../money/usage-credits/usage-credits.constants';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Productos patrocinados de /search. El vendedor elige un producto y cuántos
 * días; se paga con créditos de uso o, si su plan incluye la función
 * "search_sponsor", sale sin costo. Aquí solo se compra y se lista: dónde
 * aparece el puesto lo decide la búsqueda del catálogo.
 */
@Injectable()
export class SponsoredPlacementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commerceResolver: CommerceResolverService,
    @Inject(FEATURE_GRANTS_FACADE)
    private readonly featureGrants: FeatureGrantsFacade,
    @Inject(USAGE_CREDITS_FACADE)
    private readonly credits: UsageCreditsFacade
  ) {}

  /** Precio de un puesto de `days` días, en créditos. */
  priceFor(days: number): Prisma.Decimal {
    return SPONSORED_SLOT_CREDITS_PER_DAY.mul(days);
  }

  /**
   * El comercio del usuario y su dueño. Los créditos y el plan son del dueño,
   * aunque opere un empleado: a él se le cobra y su plan es el que cuenta.
   */
  private async commerceContext(userId: string) {
    const commerceId = await this.commerceResolver.resolve(userId);
    const commerce = await this.prisma.commerce.findUnique({
      where: { id: commerceId },
      select: { userId: true },
    });
    if (!commerce) throw new NotFoundException('Comercio no encontrado');
    return {
      commerceId,
      ownerId: commerce.userId,
      isOwner: commerce.userId === userId,
    };
  }

  /** Lo que el vendedor ve antes de comprar: opciones, precios y saldo. */
  async quote(userId: string) {
    const { ownerId, isOwner } = await this.commerceContext(userId);
    const [includedInPlan, balance] = await Promise.all([
      this.featureGrants.hasFeature(ownerId, SPONSORED_SLOT_FEATURE_KEY),
      this.credits.isEnabled()
        ? this.credits.getAvailable(ownerId)
        : Promise.resolve(new Prisma.Decimal(0)),
    ]);
    return {
      data: {
        canPurchase: isOwner,
        includedInPlan,
        creditsEnabled: this.credits.isEnabled(),
        balance: Number(balance),
        maxActive: SPONSORED_SLOT_MAX_ACTIVE,
        options: SPONSORED_SLOT_DAY_OPTIONS.map((days) => ({
          days,
          credits: includedInPlan ? 0 : Number(this.priceFor(days)),
        })),
      },
    };
  }

  /** Puestos vigentes y recientes del comercio del usuario. */
  async listMine(userId: string) {
    const { commerceId } = await this.commerceContext(userId);
    const data = await this.prisma.sponsoredPlacement.findMany({
      where: { commerceId },
      orderBy: { endsAt: 'desc' },
      take: 50,
      select: {
        id: true,
        productId: true,
        source: true,
        credits: true,
        startsAt: true,
        endsAt: true,
        product: { select: { name: true, image: true } },
      },
    });
    const now = new Date();
    return {
      data: data.map((p) => ({
        ...p,
        credits: Number(p.credits),
        active: p.startsAt <= now && p.endsAt > now,
      })),
    };
  }

  async purchase(userId: string, productId: string, days: number) {
    if (!(SPONSORED_SLOT_DAY_OPTIONS as readonly number[]).includes(days)) {
      throw new BadRequestException(
        `Elige una duración válida: ${SPONSORED_SLOT_DAY_OPTIONS.join(', ')} días`
      );
    }
    const { commerceId, isOwner } = await this.commerceContext(userId);
    if (!isOwner) {
      throw new ForbiddenException(
        'Solo el dueño del comercio puede patrocinar productos'
      );
    }
    const product = await this.prisma.product.findFirst({
      where: { id: productId, commerceId },
      select: { id: true, status: true, forSale: true },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');
    if (product.status !== ProductStatus.AVAILABLE || !product.forSale) {
      throw new BadRequestException(
        'Solo puedes patrocinar un producto disponible y a la venta'
      );
    }

    const now = new Date();
    const active = await this.prisma.sponsoredPlacement.findMany({
      where: { commerceId, endsAt: { gt: now } },
      select: { productId: true },
    });
    if (active.some((p) => p.productId === productId)) {
      throw new ConflictException('Este producto ya está patrocinado');
    }
    if (active.length >= SPONSORED_SLOT_MAX_ACTIVE) {
      throw new ConflictException(
        `Ya tienes ${SPONSORED_SLOT_MAX_ACTIVE} productos patrocinados a la vez`
      );
    }

    const includedInPlan = await this.featureGrants.hasFeature(
      userId,
      SPONSORED_SLOT_FEATURE_KEY
    );
    const price = this.priceFor(days);
    const endsAt = new Date(now.getTime() + days * DAY_MS);

    if (includedInPlan) {
      // Un uso del plan (si la función lleva contador); si se agotó justo
      // ahora se cae al cobro en créditos de abajo.
      const used = await this.featureGrants.consumeUsage(
        userId,
        SPONSORED_SLOT_FEATURE_KEY
      );
      if (used) {
        const created = await this.prisma.sponsoredPlacement.create({
          data: {
            commerceId,
            productId,
            source: 'PLAN',
            credits: 0,
            startsAt: now,
            endsAt,
          },
        });
        return { data: created };
      }
    }

    if (!this.credits.isEnabled()) {
      throw new BadRequestException(
        'Patrocinar no está disponible para tu plan'
      );
    }
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const placement = await tx.sponsoredPlacement.create({
          data: {
            commerceId,
            productId,
            source: 'CREDITS',
            credits: price,
            startsAt: now,
            endsAt,
          },
        });
        await this.credits.consume(tx, {
          userId,
          units: price,
          concept: 'SPONSORED_SLOT',
          reference: `SPONSOR-${placement.id}`,
          metadata: { productId, days },
        });
        return placement;
      });
      return { data: created };
    } catch (err) {
      if (err instanceof InsufficientUsageCreditsError) {
        throw new BadRequestException({
          message: 'No te alcanzan los créditos para patrocinar este producto.',
          errorCode: 'USAGE_CREDITS_INSUFFICIENT',
        });
      }
      throw err;
    }
  }
}
