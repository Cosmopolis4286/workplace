import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CashService } from '../cash/cash.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { CommerceResolverService } from '../../../common/commerce-resolver/commerce-resolver.service';
import {
  caracasDayEndOf,
  caracasDayStartOf,
  caracasYmd,
} from '../../../common/utils/caracas-date.util';
import { toNumber } from '../../../common/money/money';
import {
  CreateCounterSaleDto,
  ListCounterSalesDto,
} from './dto/counter-sale.dto';
import {
  fractionalLines,
  resolveSoldAt,
  saleTotal,
  stockLines,
} from './counter-sale.util';
import { moveFractionalStock, moveStock } from '../orders/move-stock.util';

@Injectable()
export class CounterSalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commerceResolver: CommerceResolverService,
    private readonly cash: CashService
  ) {}

  getCommerceId(userId: string) {
    return this.commerceResolver.resolve(userId);
  }

  /**
   * Registra una venta. Idempotente por (comercio, clientId): si el teléfono
   * reenvía una venta que ya llegó, devuelve la existente con `duplicate: true`.
   */
  async create(commerceId: string, userId: string, dto: CreateCounterSaleDto) {
    const existing = await this.prisma.counterSale.findUnique({
      where: { commerceId_clientId: { commerceId, clientId: dto.clientId } },
    });
    if (existing) return { sale: this.present(existing), duplicate: true };

    const items = dto.items.map((i) => ({
      name: i.name.trim(),
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      ...(i.productId ? { productId: i.productId } : {}),
    }));
    if (items.some((i) => !i.name)) {
      throw new BadRequestException('Cada artículo necesita un nombre');
    }
    const total = saleTotal(items);
    if (total <= 0) {
      throw new BadRequestException('El total de la venta debe ser mayor a 0');
    }

    try {
      // La venta y el descuento de inventario van juntos: o ambos o ninguno,
      // y un reenvío (P2002) nunca descuenta dos veces.
      const sale = await this.prisma.$transaction(async (tx) => {
        const created = await tx.counterSale.create({
          data: {
            commerceId,
            clientId: dto.clientId,
            soldAt: resolveSoldAt(dto.soldAt),
            items: items as unknown as Prisma.InputJsonValue,
            total,
            currency: dto.currency ?? 'USD',
            paymentMethod: dto.paymentMethod,
            note: dto.note?.trim() || null,
            recordedBy: userId,
          },
        });
        await moveStock(tx, commerceId, stockLines(items), -1);
        await moveFractionalStock(tx, commerceId, fractionalLines(items));
        // Efectivo (en dólares o en bolívares) anotado tarde: si ya cerró la
        // caja donde se hizo, se suma a ese cierre (la sesión abierta lo cuenta
        // sola por soldAt).
        if (
          (created.currency === 'USD' || created.currency === 'VES') &&
          created.paymentMethod === 'CASH'
        ) {
          await this.cash.applyLateCashSale(
            tx,
            commerceId,
            created.soldAt,
            created.total,
            created.currency
          );
        }
        return created;
      });
      return { sale: this.present(sale), duplicate: false };
    } catch (err) {
      // Dos envíos simultáneos de la misma venta: gana el primero.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const sale = await this.prisma.counterSale.findUnique({
          where: {
            commerceId_clientId: { commerceId, clientId: dto.clientId },
          },
        });
        if (sale) return { sale: this.present(sale), duplicate: true };
      }
      throw err;
    }
  }

  /** Ventas del día (hora de Caracas) con totales por moneda y medio de pago. */
  async listDay(commerceId: string, dto: ListCounterSalesDto) {
    const day = dto.day ?? caracasYmd(new Date());
    const from = caracasDayStartOf(day);
    const to = caracasDayEndOf(day);
    if (!from || !to) throw new BadRequestException('Fecha inválida');

    const rows = await this.prisma.counterSale.findMany({
      where: { commerceId, soldAt: { gte: from, lte: to } },
      orderBy: { soldAt: 'desc' },
      take: 500,
    });

    const byCurrency = new Map<
      string,
      {
        currency: string;
        count: number;
        total: number;
        byMethod: Record<string, number>;
      }
    >();
    for (const r of rows) {
      const g = byCurrency.get(r.currency) ?? {
        currency: r.currency,
        count: 0,
        total: 0,
        byMethod: {},
      };
      const amount = toNumber(r.total);
      g.count++;
      g.total = Math.round((g.total + amount) * 100) / 100;
      g.byMethod[r.paymentMethod] =
        Math.round(((g.byMethod[r.paymentMethod] ?? 0) + amount) * 100) / 100;
      byCurrency.set(r.currency, g);
    }
    return {
      day,
      sales: rows.map((r) => this.present(r)),
      totals: [...byCurrency.values()],
    };
  }

  private present(s: {
    id: string;
    clientId: string;
    soldAt: Date;
    items: Prisma.JsonValue;
    total: Prisma.Decimal;
    currency: string;
    paymentMethod: string;
    note: string | null;
  }) {
    return {
      id: s.id,
      clientId: s.clientId,
      soldAt: s.soldAt,
      items: s.items,
      total: toNumber(s.total),
      currency: s.currency,
      paymentMethod: s.paymentMethod,
      note: s.note,
    };
  }
}
