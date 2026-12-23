import { Injectable, NotFoundException } from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import { PrismaService } from '../../../prisma/prisma.service';
import { PurchasesService } from '../purchases/purchases.service';
import { average, RATE_SCALE, toNumber } from '../../../common/money/money';
import { evaluateMargin } from './margin-alert.util';

// Mismas 5 compras recientes que usa el costo de reposición del producto.
const SAMPLE = 5;
const MAX_PRODUCTS = 2000;
const MAX_PURCHASES = 20000;

@Injectable()
export class PriceGuardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly purchases: PurchasesService,
    private readonly i18n: I18nService
  ) {}

  // Costo de reposición "efectivo" para Price Guard: el promedio de compras
  // recientes si existen, si no el costo histórico cargado a mano — siempre
  // hay un número con el que calcular, aunque no sea el ideal. Ver
  // WORKPLACE_VISION.md sección 5 (Costo de reposición) y 6 (Price Guard).
  private effectiveReplacementCost(replacement: {
    hasPurchaseData: boolean;
    averageReplacementCostUsd: number | null;
    historicalCost: number;
  }): number {
    return replacement.hasPurchaseData &&
      replacement.averageReplacementCostUsd !== null
      ? replacement.averageReplacementCostUsd
      : replacement.historicalCost;
  }

  private async resolveMinMarginPct(
    productId: string,
    commerceId: string
  ): Promise<number> {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, commerceId },
      select: { minMarginPct: true },
    });
    if (!product)
      throw new NotFoundException(this.i18n.t('purchases.product_not_found'));
    if (product.minMarginPct !== null && product.minMarginPct !== undefined) {
      return toNumber(product.minMarginPct, RATE_SCALE);
    }
    const settings = await this.prisma.commerceSettings.findUnique({
      where: { commerceId },
      select: { minMarginPct: true },
    });
    return toNumber(settings?.minMarginPct ?? 15, RATE_SCALE);
  }

  // Precio mínimo recomendado = costo / (1 - margen). Ej.: costo $13, margen
  // mínimo 20% -> 13 / 0.8 = $16.25 (mismo ejemplo del audit estratégico).
  private minPriceFor(cost: number, minMarginPct: number): number {
    const marginFraction = minMarginPct / 100;
    if (marginFraction >= 1) return Infinity; // margen >=100% es matemáticamente imposible de alcanzar
    return Math.round((cost / (1 - marginFraction)) * 100) / 100;
  }

  async getMinPrice(productId: string, commerceId: string) {
    const replacement = await this.purchases.getReplacementCost(
      productId,
      commerceId
    );
    const minMarginPct = await this.resolveMinMarginPct(productId, commerceId);
    const cost = this.effectiveReplacementCost(replacement);
    const minPrice = this.minPriceFor(cost, minMarginPct);

    return {
      productId,
      currentPrice: replacement.price,
      replacementCostUsd: cost,
      minMarginPct,
      minPrice,
      belowMinPrice: replacement.price < minPrice,
      usingReplacementCost: replacement.hasPurchaseData,
    };
  }

  // "¿Qué pasa si el tipo de cambio sube X%?" — aplica el incremento sobre
  // el costo de reposición efectivo y recalcula el precio mínimo y el margen
  // resultante con el precio ACTUAL, sin tocar ningún dato real todavía.
  async simulatePriceChange(
    productId: string,
    commerceId: string,
    costIncreasePct: number
  ) {
    const replacement = await this.purchases.getReplacementCost(
      productId,
      commerceId
    );
    const minMarginPct = await this.resolveMinMarginPct(productId, commerceId);
    const currentCost = this.effectiveReplacementCost(replacement);
    const simulatedCost =
      Math.round(currentCost * (1 + costIncreasePct / 100) * 100) / 100;
    const simulatedMinPrice = this.minPriceFor(simulatedCost, minMarginPct);

    const price = replacement.price;
    const simulatedMarginPct =
      price > 0
        ? Math.round(((price - simulatedCost) / price) * 1000) / 10
        : null;

    return {
      productId,
      currentPrice: price,
      currentCostUsd: currentCost,
      costIncreasePct,
      simulatedCostUsd: simulatedCost,
      simulatedMinPrice,
      simulatedMarginPct,
      belowSimulatedMinPrice: price < simulatedMinPrice,
    };
  }

  /**
   * Productos cuyo precio ya no cubre el costo de reposición con el margen
   * mínimo, los más desfasados primero. Una sola pasada para todo el
   * comercio (no producto por producto).
   */
  async getMarginAlerts(commerceId: string) {
    const [products, settings] = await Promise.all([
      this.prisma.product.findMany({
        where: {
          commerceId,
          isBundle: false,
          price: { gt: 0 },
          status: { not: 'UNAVAILABLE' },
        },
        select: {
          id: true,
          name: true,
          price: true,
          cost: true,
          minMarginPct: true,
        },
        take: MAX_PRODUCTS,
      }),
      this.prisma.commerceSettings.findUnique({
        where: { commerceId },
        select: { minMarginPct: true },
      }),
    ]);
    if (products.length === 0) return { data: [] };

    const defaultMargin = toNumber(settings?.minMarginPct ?? 15, RATE_SCALE);
    const purchases = await this.prisma.purchase.findMany({
      where: { commerceId, productId: { in: products.map((p) => p.id) } },
      orderBy: { purchasedAt: 'desc' },
      select: { productId: true, unitCostUsd: true },
      take: MAX_PURCHASES,
    });
    const recent = new Map<
      string,
      (typeof purchases)[number]['unitCostUsd'][]
    >();
    for (const p of purchases) {
      const list = recent.get(p.productId) ?? [];
      if (list.length < SAMPLE) {
        list.push(p.unitCostUsd);
        recent.set(p.productId, list);
      }
    }

    const data = products
      .map((p) => {
        const samples = recent.get(p.id);
        const fromPurchases = !!samples && samples.length > 0;
        const costUsd = fromPurchases
          ? toNumber(average(samples), RATE_SCALE)
          : toNumber(p.cost, RATE_SCALE);
        const price = toNumber(p.price);
        const minMarginPct =
          p.minMarginPct !== null && p.minMarginPct !== undefined
            ? toNumber(p.minMarginPct, RATE_SCALE)
            : defaultMargin;
        const e = evaluateMargin({ price, costUsd, minMarginPct });
        return {
          productId: p.id,
          name: p.name,
          price,
          costUsd,
          usingReplacementCost: fromPurchases,
          minMarginPct,
          marginPct: e.marginPct,
          minPrice: e.minPrice,
          gapUsd: e.gapUsd,
          belowMin: e.belowMin,
        };
      })
      .filter((r) => r.belowMin)
      .sort((a, b) => b.gapUsd - a.gapUsd)
      .slice(0, 100)
      .map(({ belowMin: _belowMin, ...row }) => row);
    return { data };
  }
}
