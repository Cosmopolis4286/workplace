import {
  Inject,
  Injectable,
  NotFoundException,
  ConflictException,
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
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { CreateSupplierQuoteDto } from './dto/create-supplier-quote.dto';
import { AlertType } from '@prisma/client';
import {
  add,
  div,
  isPositive,
  mul,
  percentChange,
  RATE_SCALE,
  roundRate,
  toNumber,
  type MoneyInput,
} from '../../../common/money/money';

// Cuántas cotizaciones anteriores del mismo proveedor+producto se miran para
// calcular "cuánto subió el precio en los últimos N días" (sección 12 de
// WORKPLACE_VISION.md — Supplier Intelligence).
const PRICE_TREND_LOOKBACK_DAYS = 30;

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(EXCHANGE_RATES_FACADE)
    private readonly exchangeRates: ExchangeRatesFacade,
    private readonly notifications: NotificationsService,
    private readonly alertEngine: AlertEngineService,
    private readonly i18n: I18nService
  ) {}

  // ── Suppliers CRUD ─────────────────────────────────────────────────────────

  async findAll(commerceId: string) {
    const suppliers = await this.prisma.supplier.findMany({
      where: { commerceId },
      orderBy: { name: 'asc' },
    });
    if (suppliers.length === 0) return [];

    // Cifras por proveedor para que el directorio sea útil de un vistazo:
    // cuánto se le ha comprado, cuándo fue la última compra y cuánto se le
    // debe. Todo scoped al comercio.
    const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
    const [purchases, payables] = await Promise.all([
      this.prisma.purchase.findMany({
        where: {
          commerceId,
          supplierId: { not: null },
          purchasedAt: { gte: since },
        },
        select: {
          supplierId: true,
          quantity: true,
          unitCostUsd: true,
          purchasedAt: true,
        },
      }),
      this.prisma.accountPayable.groupBy({
        by: ['supplierId'],
        where: {
          commerceId,
          supplierId: { not: null },
          status: { in: ['PENDING', 'OVERDUE'] },
        },
        _sum: { amountUsd: true },
        _count: { _all: true },
      }),
    ]);

    const stats = new Map<
      string,
      { count: number; total: MoneyInput; last: Date | null }
    >();
    for (const p of purchases) {
      const key = p.supplierId as string;
      const cur = stats.get(key) ?? { count: 0, total: 0, last: null };
      cur.count += 1;
      cur.total = add(cur.total, mul(p.unitCostUsd, p.quantity));
      if (!cur.last || p.purchasedAt > cur.last) cur.last = p.purchasedAt;
      stats.set(key, cur);
    }
    const owed = new Map(
      payables.map((g) => [
        g.supplierId as string,
        { amount: g._sum.amountUsd ?? 0, count: g._count._all },
      ])
    );

    return suppliers.map((s) => {
      const st = stats.get(s.id);
      const debt = owed.get(s.id);
      return {
        ...s,
        stats: {
          purchasesCount12m: st?.count ?? 0,
          totalPurchasedUsd12m: toNumber(st?.total ?? 0),
          lastPurchaseAt: st?.last ?? null,
          pendingPayablesUsd: toNumber(debt?.amount ?? 0),
          pendingPayablesCount: debt?.count ?? 0,
        },
      };
    });
  }

  async findOne(id: string, commerceId: string) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, commerceId },
    });
    if (!supplier)
      throw new NotFoundException(this.i18n.t('suppliers.not_found'));
    return supplier;
  }

  async create(commerceId: string, dto: CreateSupplierDto) {
    dto.name = dto.name.trim();
    const existing = await this.prisma.supplier.findFirst({
      where: { name: { equals: dto.name, mode: 'insensitive' }, commerceId },
    });
    if (existing)
      throw new ConflictException(this.i18n.t('suppliers.name_taken'));

    return this.prisma.supplier.create({ data: { ...dto, commerceId } });
  }

  async update(id: string, commerceId: string, dto: UpdateSupplierDto) {
    await this.findOne(id, commerceId);

    if (dto.name) {
      dto.name = dto.name.trim();
      const existing = await this.prisma.supplier.findFirst({
        where: {
          name: { equals: dto.name, mode: 'insensitive' },
          commerceId,
          id: { not: id },
        },
      });
      if (existing)
        throw new ConflictException(this.i18n.t('suppliers.name_taken'));
    }

    return this.prisma.supplier.update({ where: { id }, data: dto });
  }

  async remove(id: string, commerceId: string) {
    await this.findOne(id, commerceId);
    // Borrar un proveedor al que todavía se le debe dejaría esa deuda
    // huérfana (sin saber a quién se paga): primero se salda o se desactiva.
    const pending = await this.prisma.accountPayable.count({
      where: {
        supplierId: id,
        commerceId,
        status: { in: ['PENDING', 'OVERDUE'] },
      },
    });
    if (pending > 0)
      throw new ConflictException(
        this.i18n.t('suppliers.has_pending_payables', {
          args: { count: pending },
        })
      );
    await this.prisma.supplier.delete({ where: { id } });
    return { message: this.i18n.t('suppliers.deleted') };
  }

  // ── Quotes ─────────────────────────────────────────────────────────────────

  async createQuote(
    supplierId: string,
    commerceId: string,
    dto: CreateSupplierQuoteDto
  ) {
    const supplier = await this.findOne(supplierId, commerceId);

    const product = await this.prisma.product.findFirst({
      where: { id: dto.productId, commerceId },
    });
    if (!product)
      throw new NotFoundException(this.i18n.t('suppliers.product_not_found'));

    if (
      dto.quotedAt &&
      new Date(dto.quotedAt).getTime() > Date.now() + 3600000
    ) {
      throw new BadRequestException(this.i18n.t('suppliers.date_in_future'));
    }

    const currencyCode = dto.currencyCode.toUpperCase();
    const resolved = await this.exchangeRates.resolveRateToUsd(currencyCode);
    if (!resolved) {
      throw new BadRequestException(
        this.i18n.t('suppliers.invalid_exchange_rate', {
          args: { code: currencyCode },
        })
      );
    }

    // 8 decimales, igual que Purchase.unitCostUsd (fracciones de centavo).
    const priceUsd = roundRate(div(dto.price, resolved.rateToUsd));

    const quote = await this.prisma.supplierQuote.create({
      data: {
        commerceId,
        supplierId,
        productId: dto.productId,
        price: dto.price,
        currencyCode,
        exchangeRateValue: resolved.rateToUsd,
        priceUsd,
        leadTimeDays: dto.leadTimeDays,
        available: dto.available ?? true,
        notes: dto.notes,
        quotedAt: dto.quotedAt ? new Date(dto.quotedAt) : undefined,
      },
    });

    // Best-effort: una falla al notificar no debe hacer fallar el registro
    // de la cotización, que ya se guardó correctamente.
    this.checkSupplierPriceChange(
      commerceId,
      supplierId,
      supplier.name,
      dto.productId,
      product.name,
      priceUsd,
      quote.id
    ).catch(() => {});

    return quote;
  }

  // Alert Engine — SUPPLIER_PRICE_CHANGE: compara la cotización recién creada
  // contra la anterior del mismo proveedor+producto dentro de la ventana de
  // lookback; si subió más del threshold configurado, notifica. Ver
  // WORKPLACE_VISION.md sección 12/21.
  private async checkSupplierPriceChange(
    commerceId: string,
    supplierId: string,
    supplierName: string,
    productId: string,
    productName: string,
    newPriceUsd: MoneyInput,
    newQuoteId: string
  ) {
    const lookbackDate = new Date(
      Date.now() - PRICE_TREND_LOOKBACK_DAYS * 24 * 60 * 60 * 1000
    );
    const previous = await this.prisma.supplierQuote.findFirst({
      where: {
        supplierId,
        productId,
        commerceId,
        id: { not: newQuoteId },
        quotedAt: { gte: lookbackDate },
        // Una cotización previa en 0 no sirve de base (división por cero):
        // se compara contra la última con precio real.
        priceUsd: { gt: 0 },
      },
      orderBy: { quotedAt: 'desc' },
    });
    if (!previous) return;

    const priceChangePct = percentChange(previous.priceUsd, newPriceUsd, 2);
    if (
      priceChangePct !== null &&
      (await this.alertEngine.shouldFire(
        commerceId,
        AlertType.SUPPLIER_PRICE_CHANGE,
        priceChangePct
      ))
    ) {
      await this.notifications.notifySupplierPriceChange(
        commerceId,
        supplierName,
        productName,
        priceChangePct,
        PRICE_TREND_LOOKBACK_DAYS
      );
    }
  }

  async listQuotesForSupplier(supplierId: string, commerceId: string) {
    await this.findOne(supplierId, commerceId);
    return this.prisma.supplierQuote.findMany({
      where: { supplierId, commerceId },
      include: { product: { select: { id: true, name: true } } },
      orderBy: { quotedAt: 'desc' },
    });
  }

  // Compara todas las cotizaciones vigentes de un producto entre proveedores,
  // ordenadas por precio, e incluye la variación % de cada proveedor respecto
  // a su cotización anterior — permite ver "Proveedor A es 4% más barato,
  // pero Proveedor B tarda menos" y "Proveedor B subió 12% en 14 días" en la
  // misma vista (sección 12 de WORKPLACE_VISION.md).
  async compareForProduct(productId: string, commerceId: string) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, commerceId },
    });
    if (!product)
      throw new NotFoundException(this.i18n.t('suppliers.product_not_found'));

    const allQuotes = await this.prisma.supplierQuote.findMany({
      where: { productId, commerceId },
      include: { supplier: { select: { id: true, name: true } } },
      orderBy: { quotedAt: 'desc' },
    });

    const lookbackDate = new Date(
      Date.now() - PRICE_TREND_LOOKBACK_DAYS * 24 * 60 * 60 * 1000
    );

    // Una sola pasada (allQuotes viene desc): la primera cotización de cada
    // proveedor es la vigente, y la base para la variación es la MÁS ANTIGUA
    // dentro de la ventana con precio > 0 — así "subió 12% en 14 días" mide
    // el período completo, y una cotización en 0 (error de carga, promo) no
    // deja la variación en Infinity ni la anula.
    type Quote = (typeof allQuotes)[number];
    const bySupplier = new Map<string, { latest: Quote; baseline?: Quote }>();
    for (const quote of allQuotes) {
      const entry = bySupplier.get(quote.supplierId);
      if (!entry) {
        bySupplier.set(quote.supplierId, { latest: quote });
      } else if (quote.quotedAt >= lookbackDate && isPositive(quote.priceUsd)) {
        entry.baseline = quote;
      }
    }

    const comparison = Array.from(bySupplier.values()).map(
      ({ latest, baseline }) => ({
        supplierId: latest.supplierId,
        supplierName: latest.supplier.name,
        priceUsd: toNumber(latest.priceUsd, RATE_SCALE),
        leadTimeDays: latest.leadTimeDays,
        available: latest.available,
        quotedAt: latest.quotedAt,
        priceChangePct: baseline
          ? percentChange(baseline.priceUsd, latest.priceUsd)
          : null,
        priceChangeLookbackDays: baseline ? PRICE_TREND_LOOKBACK_DAYS : null,
      })
    );

    // Los proveedores sin disponibilidad van al final: el "más barato" que se
    // recomienda tiene que poder surtir (antes podía salir uno agotado).
    comparison.sort(
      (a, b) =>
        Number(b.available) - Number(a.available) || a.priceUsd - b.priceUsd
    );
    const cheapestAvailable = comparison.find((c) => c.available);

    return {
      productId,
      productName: product.name,
      quotes: comparison,
      cheapestSupplierId: cheapestAvailable?.supplierId ?? null,
    };
  }
}
