import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ProductStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { CommerceResolverService } from '../../../common/commerce-resolver/commerce-resolver.service';
import { toNumber } from '../../../common/money/money';
import {
  isWholeUnit,
  splitStock,
  stockAvailable,
} from '../../../common/utils/stock-fraction.util';
import { monthRange } from '../../platform/reports/income-statement.util';
import { caracasYmd } from '../../../common/utils/caracas-date.util';
import { CreateStockLossDto } from './dto/stock-loss.dto';
import { expiryInfo, lossCostUsd, parseExpiry } from './expiry.util';

@Injectable()
export class StockLossesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commerceResolver: CommerceResolverService
  ) {}

  /**
   * Registra una merma y baja el inventario en la misma transacción. Con la
   * fila del producto bloqueada: dos mermas a la vez (o una venta) no se pisan,
   * y no se puede perder más de lo que hay.
   */
  async record(userId: string, dto: CreateStockLossDto) {
    const commerceId = await this.commerceResolver.resolve(userId);
    const product = await this.prisma.product.findFirst({
      where: { id: dto.productId, commerceId },
      select: { id: true, name: true, unit: true, cost: true, isBundle: true },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');
    if (product.isBundle) {
      throw new BadRequestException(
        'Un pack no tiene stock propio: registra la merma en sus productos'
      );
    }
    if (isWholeUnit(product.unit) && !Number.isInteger(dto.quantity)) {
      throw new BadRequestException(
        `«${product.name}» se cuenta por ${product.unit} entero: la cantidad no puede tener decimales`
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        { stock: number; stockFraction: Prisma.Decimal | string | number }[]
      >`SELECT "stock", "stockFraction" FROM "products"
        WHERE "id" = ${product.id} AND "commerceId" = ${commerceId}
        FOR UPDATE`;
      if (rows.length === 0)
        throw new NotFoundException('Producto no encontrado');
      const available = stockAvailable(rows[0].stock, rows[0].stockFraction);
      if (dto.quantity > available) {
        throw new ConflictException(
          `Solo hay ${available} ${product.unit} de «${product.name}» en inventario: no puedes registrar una merma mayor. Si el inventario está desactualizado, corrígelo primero.`
        );
      }
      const next = splitStock(Math.max(0, available - dto.quantity));
      await tx.product.update({ where: { id: product.id }, data: next });

      // Estado de stock sin pisar el UNAVAILABLE que decidió el comercio.
      const fresh = await tx.product.findUnique({
        where: { id: product.id },
        select: { stock: true, minStock: true, status: true },
      });
      if (fresh && fresh.status !== ProductStatus.UNAVAILABLE) {
        const status =
          fresh.stock === 0
            ? ProductStatus.OUT_OF_STOCK
            : fresh.stock <= fresh.minStock
              ? ProductStatus.LOW_STOCK
              : ProductStatus.AVAILABLE;
        if (status !== fresh.status) {
          await tx.product.update({
            where: { id: product.id },
            data: { status },
          });
        }
      }
      // Sin stock ya no hay nada que vencer.
      if (next.stock === 0) {
        await tx.product.update({
          where: { id: product.id },
          data: { expiresAt: null },
        });
      }

      const created = await tx.stockLoss.create({
        data: {
          commerceId,
          productId: product.id,
          productName: product.name,
          unit: product.unit,
          quantity: dto.quantity,
          unitCostUsd: product.cost,
          reason: dto.reason,
          note: dto.note || null,
          createdBy: userId,
        },
      });
      return this.present(created);
    });
  }

  async list(userId: string, month?: string) {
    const commerceId = await this.commerceResolver.resolve(userId);
    const { from, to } = monthRange(
      month ?? caracasYmd(new Date()).slice(0, 7)
    );
    const rows = await this.prisma.stockLoss.findMany({
      where: { commerceId, lostAt: { gte: from, lt: to } },
      orderBy: { lostAt: 'desc' },
      take: 300,
    });
    const data = rows.map((r) => this.present(r));
    const byReason = new Map<
      string,
      { reason: string; costUsd: number; count: number }
    >();
    let totalCostUsd = 0;
    for (const r of data) {
      totalCostUsd += r.costUsd;
      const cur = byReason.get(r.reason) ?? {
        reason: r.reason,
        costUsd: 0,
        count: 0,
      };
      cur.costUsd = Math.round((cur.costUsd + r.costUsd) * 100) / 100;
      cur.count += 1;
      byReason.set(r.reason, cur);
    }
    return {
      data,
      totalCostUsd: Math.round(totalCostUsd * 100) / 100,
      byReason: [...byReason.values()].sort((a, b) => b.costUsd - a.costUsd),
    };
  }

  /** Productos con fecha de vencimiento y algo en inventario, los que vencen antes primero. */
  async expiring(userId: string) {
    const commerceId = await this.commerceResolver.resolve(userId);
    return this.expiringFor(commerceId);
  }

  async expiringFor(commerceId: string, now = new Date()) {
    const products = await this.prisma.product.findMany({
      where: { commerceId, expiresAt: { not: null }, stock: { gt: 0 } },
      select: {
        id: true,
        name: true,
        unit: true,
        stock: true,
        stockFraction: true,
        cost: true,
        expiresAt: true,
      },
      orderBy: { expiresAt: 'asc' },
      take: 200,
    });
    const data = products
      .map((p) => {
        const quantity = stockAvailable(p.stock, p.stockFraction);
        const info = expiryInfo(p.expiresAt as Date, now);
        return {
          productId: p.id,
          name: p.name,
          unit: p.unit,
          quantity,
          expiresAt: caracasYmd(p.expiresAt as Date),
          daysLeft: info.daysLeft,
          state: info.state,
          costAtRiskUsd: lossCostUsd(quantity, toNumber(p.cost, 8)),
        };
      })
      .filter((p) => p.quantity > 0 && p.state !== 'OK');
    return { data };
  }

  async setExpiry(
    userId: string,
    productId: string,
    expiresAt?: string | null
  ) {
    const commerceId = await this.commerceResolver.resolve(userId);
    const date = parseExpiry(expiresAt ?? null);
    if (expiresAt && !date) throw new BadRequestException('Fecha inválida');
    const done = await this.prisma.product.updateMany({
      where: { id: productId, commerceId },
      data: { expiresAt: date ?? null },
    });
    if (done.count === 0) throw new NotFoundException('Producto no encontrado');
    return { expiresAt: date ? caracasYmd(date) : null };
  }

  private present(r: {
    id: string;
    productId: string | null;
    productName: string;
    unit: string;
    quantity: Prisma.Decimal;
    unitCostUsd: Prisma.Decimal;
    reason: string;
    note: string | null;
    lostAt: Date;
  }) {
    const quantity = toNumber(r.quantity, 3);
    return {
      id: r.id,
      productId: r.productId,
      productName: r.productName,
      unit: r.unit,
      quantity,
      reason: r.reason,
      note: r.note,
      lostAt: r.lostAt,
      costUsd: lossCostUsd(quantity, toNumber(r.unitCostUsd, 8)),
    };
  }
}
