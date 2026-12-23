import {
  Inject,
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  EXCHANGE_RATES_FACADE,
  ExchangeRatesFacade,
} from '../../money/exchange-rates/exchange-rates.facade';
import { NotificationsService } from '../../engagement/notifications/notifications.service';
import { AlertEngineService } from '../alert-engine/alert-engine.service';
import {
  caracasDayEndOf,
  caracasDayStartOf,
} from '../../../common/utils/caracas-date.util';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { needsRestock, suggestRestockQty } from './restock.util';
import {
  isWholeUnit,
  splitStock,
  stockAvailable,
} from '../../../common/utils/stock-fraction.util';
import { QueryPurchasesDto } from './dto/query-purchases.dto';
import { AlertType, Prisma, ProductStatus } from '@prisma/client';
import {
  average,
  div,
  isPositive,
  mul,
  RATE_SCALE,
  roundRate,
  sub,
  toNumber,
  type MoneyInput,
} from '../../../common/money/money';

// Cuántas compras recientes se promedian para el "costo de reposición
// promedio" — ver WORKPLACE_VISION.md (Business Shield, sección 5).
const REPLACEMENT_COST_SAMPLE_SIZE = 5;

@Injectable()
export class PurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(EXCHANGE_RATES_FACADE)
    private readonly exchangeRates: ExchangeRatesFacade,
    private readonly notifications: NotificationsService,
    private readonly alertEngine: AlertEngineService,
    private readonly i18n: I18nService
  ) {}

  // Resuelve moneda -> tasa a USD en el momento de la compra. USD es la
  // moneda base del sistema y no requiere fila en ExchangeRate.
  private async resolveRate(
    currencyCode: string
  ): Promise<{ rateToUsd: Prisma.Decimal; source: string | null }> {
    const resolved = await this.exchangeRates.resolveRateToUsd(currencyCode);
    if (!resolved) {
      throw new BadRequestException(
        this.i18n.t('purchases.invalid_exchange_rate', {
          args: { code: currencyCode.toUpperCase() },
        })
      );
    }
    return resolved;
  }

  async create(commerceId: string, userId: string, dto: CreatePurchaseDto) {
    const product = await this.prisma.product.findFirst({
      where: { id: dto.productId, commerceId },
    });
    if (!product)
      throw new NotFoundException(this.i18n.t('purchases.product_not_found'));

    // 2,5 «unidades» no existe: lo decimal es para kg, litros, etc.
    if (!Number.isInteger(dto.quantity) && isWholeUnit(product.unit)) {
      throw new BadRequestException(
        'Este producto se vende por unidad: la cantidad comprada debe ser un número entero. Cambia la unidad del producto a kg o litros para comprar con decimales.'
      );
    }

    if (dto.supplierId) {
      const supplier = await this.prisma.supplier.findFirst({
        where: { id: dto.supplierId, commerceId },
      });
      if (!supplier)
        throw new NotFoundException(
          this.i18n.t('purchases.supplier_not_found')
        );
    }

    // Una compra no puede estar fechada en el futuro (distorsionaría el
    // "costo de reposición", que toma las compras más recientes).
    const purchasedAt = dto.purchasedAt ? new Date(dto.purchasedAt) : undefined;
    if (purchasedAt && purchasedAt.getTime() > Date.now() + 60 * 60 * 1000) {
      throw new BadRequestException(this.i18n.t('purchases.date_in_future'));
    }

    const currencyCode = dto.currencyCode.toUpperCase();
    const { rateToUsd, source } = await this.resolveRate(currencyCode);
    // 8 decimales: el costo unitario en USD de un producto barato en Bs es
    // fracción de centavo (1 Bs / 36.5 = 0.0274 USD) y redondearlo al centavo
    // distorsionaría los márgenes.
    const unitCostUsd = roundRate(div(dto.unitCost, rateToUsd));

    // Reponer stock y registrar la compra en una sola transacción: sin esto,
    // comprarle a un proveedor no aumentaba el inventario disponible y había
    // que ir aparte a ajustar stock a mano (flujo compra→stock desconectado).
    const purchase = await this.prisma.$transaction(async (tx) => {
      const created = await tx.purchase.create({
        data: {
          commerceId,
          productId: dto.productId,
          supplierId: dto.supplierId,
          quantity: dto.quantity,
          unitCost: dto.unitCost,
          currencyCode,
          exchangeRateValue: rateToUsd,
          exchangeRateSource: source,
          unitCostUsd,
          purchasedAt,
          notes: dto.notes,
          createdBy: userId,
        },
        include: {
          supplier: { select: { id: true, name: true } },
          product: { select: { id: true, name: true, unit: true } },
        },
      });

      await this.adjustStock(tx, commerceId, product.id, dto.quantity);
      // Opcional: dejar el costo del producto (USD) igual al de esta compra.
      if (dto.updateProductCost) {
        await tx.product.update({
          where: { id: product.id },
          data: { cost: unitCostUsd },
        });
      }

      return created;
    });

    // Best-effort: una falla al notificar no debe hacer fallar el registro
    // de la compra, que ya se guardó correctamente.
    this.checkMarginDrop(commerceId, dto.productId, product.name).catch(
      () => {}
    );

    return purchase;
  }

  /**
   * Mueve el stock de forma atómica (increment/decrement en la base, no
   * "leer, sumar y escribir": una venta concurrente se perdía) y recalcula el
   * estado de stock sin pisar el UNAVAILABLE que decidió el comercio.
   */
  private async adjustStock(
    tx: Prisma.TransactionClient,
    commerceId: string,
    productId: string,
    delta: number
  ) {
    if (Number.isInteger(delta)) {
      // Camino entero: atómico en la base, sin leer antes.
      if (delta < 0) {
        // Nunca bajar de 0 (si ya se vendió parte de lo comprado).
        const taken = await tx.product.updateMany({
          where: { id: productId, commerceId, stock: { gte: -delta } },
          data: { stock: { decrement: -delta } },
        });
        if (taken.count === 0) {
          await tx.product.updateMany({
            where: { id: productId, commerceId },
            data: { stock: 0, stockFraction: 0 },
          });
        }
      } else {
        await tx.product.updateMany({
          where: { id: productId, commerceId },
          data: { stock: { increment: delta } },
        });
      }
    } else {
      // Cantidad con decimales: lo disponible es stock − fracción vendida, así
      // que se recalcula con la fila bloqueada (dos compras a la vez no se
      // pisan) y se vuelve a partir en entero + fracción.
      const rows = await tx.$queryRaw<
        { stock: number; stockFraction: Prisma.Decimal | string | number }[]
      >`SELECT "stock", "stockFraction" FROM "products"
        WHERE "id" = ${productId} AND "commerceId" = ${commerceId}
        FOR UPDATE`;
      if (rows.length > 0) {
        const available = stockAvailable(rows[0].stock, rows[0].stockFraction);
        const next = splitStock(Math.max(0, available + delta));
        await tx.product.updateMany({
          where: { id: productId, commerceId },
          data: next,
        });
      }
    }
    const updated = await tx.product.findUnique({
      where: { id: productId },
      select: { stock: true, minStock: true, status: true },
    });
    if (!updated || updated.status === ProductStatus.UNAVAILABLE) return;
    const status =
      updated.stock === 0
        ? ProductStatus.OUT_OF_STOCK
        : updated.stock <= updated.minStock
          ? ProductStatus.LOW_STOCK
          : ProductStatus.AVAILABLE;
    if (status !== updated.status) {
      await tx.product.update({ where: { id: productId }, data: { status } });
    }
  }

  private async checkMarginDrop(
    commerceId: string,
    productId: string,
    productName: string
  ) {
    const replacement = await this.getReplacementCost(productId, commerceId);
    if (
      !replacement.hasPurchaseData ||
      replacement.marginHistoricalPct === null ||
      replacement.marginReplacementPct === null
    ) {
      return;
    }
    const drop =
      replacement.marginHistoricalPct - replacement.marginReplacementPct;
    // Threshold configurable por comercio (Alert Engine, ver
    // WORKPLACE_VISION.md sección 21) — antes era un valor fijo en código.
    if (
      await this.alertEngine.shouldFire(commerceId, AlertType.MARGIN_DROP, drop)
    ) {
      await this.notifications.notifyMarginDrop(
        commerceId,
        productName,
        replacement.marginHistoricalPct,
        replacement.marginReplacementPct
      );
    }
  }

  async findAll(commerceId: string, query: QueryPurchasesDto) {
    const {
      productId,
      supplierId,
      dateFrom,
      dateTo,
      page = 1,
      limit = 20,
    } = query;

    const where: any = { commerceId };
    if (productId) where.productId = productId;
    if (supplierId) where.supplierId = supplierId;
    if (dateFrom || dateTo) {
      where.purchasedAt = {};
      const from = dateFrom ? caracasDayStartOf(dateFrom) : null;
      const to = dateTo ? caracasDayEndOf(dateTo) : null;
      if (from) where.purchasedAt.gte = from;
      if (to) where.purchasedAt.lte = to;
    }

    const [data, total] = await Promise.all([
      this.prisma.purchase.findMany({
        where,
        include: {
          supplier: { select: { id: true, name: true } },
          product: { select: { id: true, name: true, unit: true } },
        },
        orderBy: { purchasedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.purchase.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async remove(id: string, commerceId: string) {
    const purchase = await this.prisma.purchase.findFirst({
      where: { id, commerceId },
    });
    if (!purchase)
      throw new NotFoundException(this.i18n.t('purchases.not_found'));
    // Anular una compra (registrada por error) devuelve el inventario: antes
    // el stock seguía inflado con mercancía que nunca llegó.
    await this.prisma.$transaction(async (tx) => {
      await tx.purchase.delete({ where: { id } });
      await this.adjustStock(
        tx,
        commerceId,
        purchase.productId,
        -toNumber(purchase.quantity, 3)
      );
    });
    return { message: this.i18n.t('purchases.deleted') };
  }

  // ── Costo de reposición (Business Shield) ───────────────────────────────
  //
  // Compara el costo histórico del producto (Product.cost, cargado a mano
  // por el comerciante) contra lo que realmente costaría reponerlo hoy,
  // calculado desde las compras reales registradas. Ver WORKPLACE_VISION.md
  // secciones 4-5.
  async getReplacementCost(productId: string, commerceId: string) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, commerceId },
    });
    if (!product)
      throw new NotFoundException(this.i18n.t('purchases.product_not_found'));

    const recentPurchases = await this.prisma.purchase.findMany({
      where: { productId, commerceId },
      orderBy: { purchasedAt: 'desc' },
      take: REPLACEMENT_COST_SAMPLE_SIZE,
    });

    // number hacia afuera (PriceGuard y el frontend operan con number).
    const historicalCost = toNumber(product.cost, RATE_SCALE);
    const price = toNumber(product.price);

    if (recentPurchases.length === 0) {
      return {
        productId,
        historicalCost,
        price,
        lastPurchaseCostUsd: null,
        averageReplacementCostUsd: null,
        marginHistoricalPct: this.marginPct(price, historicalCost),
        marginReplacementPct: null,
        hasPurchaseData: false,
      };
    }

    const lastPurchaseCostUsd = toNumber(
      recentPurchases[0].unitCostUsd,
      RATE_SCALE
    );
    const averageReplacementCostUsd = toNumber(
      average(recentPurchases.map((p) => p.unitCostUsd)),
      RATE_SCALE
    );

    return {
      productId,
      historicalCost,
      price,
      lastPurchaseCostUsd,
      averageReplacementCostUsd,
      marginHistoricalPct: this.marginPct(price, historicalCost),
      marginReplacementPct: this.marginPct(price, averageReplacementCostUsd),
      hasPurchaseData: true,
      samplesUsed: recentPurchases.length,
    };
  }

  /**
   * Productos que conviene reponer (stock en o bajo su mínimo), los más
   * urgentes primero, con la última compra para pre-llenar la siguiente.
   * Excluye packs y platos con receta: su stock real vive en sus componentes.
   */
  async getRestockSuggestions(commerceId: string) {
    const candidates = await this.prisma.product.findMany({
      where: {
        commerceId,
        isBundle: false,
        recipeItems: { none: {} },
        minStock: { gt: 0 },
      },
      select: {
        id: true,
        name: true,
        stock: true,
        stockFraction: true,
        minStock: true,
        maxStock: true,
      },
      take: 2000,
    });
    // Se compara lo realmente disponible (12,5 kg), no el entero de la columna.
    const low = candidates
      .map((c) => ({
        ...c,
        stock: stockAvailable(c.stock, c.stockFraction),
      }))
      .filter(needsRestock)
      .sort((a, b) => a.stock - a.minStock - (b.stock - b.minStock))
      .slice(0, 50);
    if (low.length === 0) return { data: [] };

    const purchases = await this.prisma.purchase.findMany({
      where: { commerceId, productId: { in: low.map((p) => p.id) } },
      orderBy: { purchasedAt: 'desc' },
      select: {
        productId: true,
        supplierId: true,
        unitCost: true,
        currencyCode: true,
        purchasedAt: true,
        supplier: { select: { name: true, phone: true } },
      },
      take: 1000,
    });
    const lastByProduct = new Map<string, (typeof purchases)[number]>();
    for (const p of purchases) {
      if (!lastByProduct.has(p.productId)) lastByProduct.set(p.productId, p);
    }

    return {
      data: low.map((p) => {
        const last = lastByProduct.get(p.id);
        return {
          productId: p.id,
          name: p.name,
          stock: p.stock,
          minStock: p.minStock,
          suggestedQty: suggestRestockQty(p),
          lastPurchase: last
            ? {
                supplierId: last.supplierId,
                supplierName: last.supplier?.name ?? null,
                supplierPhone: last.supplier?.phone ?? null,
                unitCost: toNumber(last.unitCost, RATE_SCALE),
                currencyCode: last.currencyCode,
                purchasedAt: last.purchasedAt,
              }
            : null,
        };
      }),
    };
  }

  private marginPct(price: MoneyInput, cost: MoneyInput | null): number | null {
    if (cost === null || !isPositive(price)) return null;
    return toNumber(mul(div(sub(price, cost), price), 100), 1);
  }

  // ── Reporte de márgenes (Business Shield, agregado) ──────────────────────
  //
  // getReplacementCost es por-producto (usado por ReplacementCostCard en el
  // modal de edición). Este método da la vista que faltaba: TODOS los
  // productos con compras registradas, ordenados por mayor caída de margen
  // (histórico vs. reposición), para que el dueño del comercio vea de un
  // vistazo qué productos están perdiendo margen sin tener que abrirlos uno
  // por uno. Reutiliza el mismo cálculo de marginPct, no lo duplica.
  async getMarginReport(commerceId: string, page = 1, limit = 20) {
    const productsWithPurchases = await this.prisma.product.findMany({
      where: { commerceId, purchases: { some: {} } },
      select: {
        id: true,
        name: true,
        price: true,
        cost: true,
        purchases: {
          orderBy: { purchasedAt: 'desc' },
          take: REPLACEMENT_COST_SAMPLE_SIZE,
          select: { unitCostUsd: true },
        },
      },
    });

    const rows = productsWithPurchases.map((p) => {
      const averageReplacementCostUsd = toNumber(
        average(p.purchases.map((pu) => pu.unitCostUsd)),
        RATE_SCALE
      );
      const marginHistoricalPct = this.marginPct(p.price, p.cost);
      const marginReplacementPct = this.marginPct(
        p.price,
        averageReplacementCostUsd
      );
      const marginDropPct =
        marginHistoricalPct !== null && marginReplacementPct !== null
          ? Math.round((marginHistoricalPct - marginReplacementPct) * 10) / 10
          : null;

      return {
        productId: p.id,
        productName: p.name,
        price: toNumber(p.price),
        historicalCost: toNumber(p.cost, RATE_SCALE),
        averageReplacementCostUsd,
        marginHistoricalPct,
        marginReplacementPct,
        marginDropPct,
        samplesUsed: p.purchases.length,
      };
    });

    // Mayor caída de margen primero; nulls (sin margen calculable) al final.
    rows.sort(
      (a, b) => (b.marginDropPct ?? -Infinity) - (a.marginDropPct ?? -Infinity)
    );

    const total = rows.length;
    const start = (page - 1) * limit;
    return {
      data: rows.slice(start, start + limit),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
}
