import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { DeliveryCollection, DeliveryStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { CommerceResolverService } from '../../../common/commerce-resolver/commerce-resolver.service';
import { DeliveryService } from './delivery.service';
import { round, sum } from '../../../common/money/money';

/**
 * Rendición de cuentas del repartidor. El repartidor cobra en la puerta
 * (efectivo, transferencia o ya pagado) y lo declara al entregar; aquí el
 * comercio cierra esas entregas con lo que el repartidor le devolvió en
 * mano. Solo el EFECTIVO pasa por las manos del repartidor, así que solo ese
 * cuenta como «por rendir»; la transferencia y lo prepagado se muestran
 * aparte, para que el comercio vea que no falta nada por conciliar.
 */
type Settleable = {
  id: string;
  orderNumber: string;
  total: Prisma.Decimal;
  deliveryFee: Prisma.Decimal;
  amountCollected: Prisma.Decimal | null;
  collectedMethod: DeliveryCollection | null;
  deliveredAt: Date | null;
};

/** Una entrega con cobro declarado distinto del total del pedido. */
export function hasCollectionMismatch(d: Settleable): boolean {
  if (!d.collectedMethod) return true; // cerrada por el comercio, sin cobro declarado
  if (d.collectedMethod === DeliveryCollection.PREPAID) return false;
  return !round(d.amountCollected ?? 0).equals(round(d.total));
}

/** Lo que el repartidor se queda de un envío: `percent` % del cobrado al cliente. */
export function driverShare(
  fee: Prisma.Decimal,
  percent: number
): Prisma.Decimal {
  return round(fee.mul(percent).div(100));
}

export function summarize(rows: Settleable[], feeSharePercent = 100) {
  const cash = rows.filter(
    (r) => r.collectedMethod === DeliveryCollection.CASH
  );
  const transfer = rows.filter(
    (r) => r.collectedMethod === DeliveryCollection.TRANSFER
  );
  const cashExpected = round(sum(cash.map((r) => r.amountCollected ?? 0)));
  // Gana el envío de TODA entrega hecha, la haya cobrado en efectivo o no: si
  // el cliente pagó por transferencia, el comercio le debe esa parte.
  const driverEarnings = round(
    sum(rows.map((r) => driverShare(r.deliveryFee, feeSharePercent)))
  );
  return {
    deliveriesCount: rows.length,
    cashExpected,
    cashCount: cash.length,
    driverEarnings,
    // Positivo: el repartidor entrega esto. Negativo: el comercio se lo debe.
    netExpected: round(cashExpected.minus(driverEarnings)),
    feeSharePercent,
    transferTotal: round(sum(transfer.map((r) => r.amountCollected ?? 0))),
    transferCount: transfer.length,
    prepaidCount: rows.filter(
      (r) => r.collectedMethod === DeliveryCollection.PREPAID
    ).length,
    undeclaredCount: rows.filter((r) => !r.collectedMethod).length,
    mismatchCount: rows.filter(hasCollectionMismatch).length,
  };
}

const SELECT = {
  id: true,
  orderNumber: true,
  total: true,
  deliveryFee: true,
  amountCollected: true,
  collectedMethod: true,
  deliveredAt: true,
} satisfies Prisma.DeliverySelect;

const MAX_ROWS = 2000;

@Injectable()
export class DriverSettlementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commerceResolver: CommerceResolverService,
    private readonly deliveries: DeliveryService
  ) {}

  /** Por cada repartidor, lo entregado que todavía no se ha rendido. */
  async pending(userId: string) {
    const commerceId = await this.commerceResolver.resolve(userId);
    const rows = await this.prisma.delivery.findMany({
      where: {
        commerceId,
        status: DeliveryStatus.DELIVERED,
        settlementId: null,
        driverId: { not: null },
      },
      select: {
        ...SELECT,
        driverId: true,
        driver: { select: { name: true, feeSharePercent: true } },
      },
      orderBy: { deliveredAt: 'asc' },
      take: MAX_ROWS,
    });

    const byDriver = new Map<string, typeof rows>();
    for (const r of rows) {
      const list = byDriver.get(r.driverId!) ?? [];
      list.push(r);
      byDriver.set(r.driverId!, list);
    }
    return [...byDriver.entries()].map(([driverId, list]) => ({
      driverId,
      driverName: list[0].driver?.name ?? 'Repartidor',
      ...summarize(list, list[0].driver?.feeSharePercent ?? 100),
      oldestDeliveredAt: list[0].deliveredAt,
      deliveries: list.map((d) => ({
        id: d.id,
        orderNumber: d.orderNumber,
        total: d.total,
        deliveryFee: d.deliveryFee,
        amountCollected: d.amountCollected,
        collectedMethod: d.collectedMethod,
        deliveredAt: d.deliveredAt,
        mismatch: hasCollectionMismatch(d),
      })),
    }));
  }

  async history(userId: string, driverId?: string) {
    const commerceId = await this.commerceResolver.resolve(userId);
    return this.prisma.driverSettlement.findMany({
      where: { commerceId, ...(driverId ? { driverId } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { driver: { select: { name: true } } },
    });
  }

  /**
   * Cierra las entregas por rendir de un repartidor. `expectedCash` es lo que
   * el comercio vio en pantalla: si mientras tanto cambió (otra entrega se
   * cerró, otra pestaña rindió), se rechaza en vez de registrar una rendición
   * sobre números que ya no son los que la persona revisó.
   */
  async create(
    userId: string,
    input: {
      driverId: string;
      cashReceived: number;
      expectedNet: number;
      note?: string;
    }
  ) {
    const commerceId = await this.commerceResolver.resolve(userId);
    const note = input.note?.trim() || undefined;

    const settlement = await this.prisma.$transaction(async (tx) => {
      const driver = await tx.driver.findFirst({
        where: { id: input.driverId, commerceId },
        select: { id: true, feeSharePercent: true },
      });
      if (!driver) {
        throw new BadRequestException(
          'Repartidor no encontrado en tu comercio'
        );
      }
      const rows = await tx.delivery.findMany({
        where: {
          commerceId,
          driverId: input.driverId,
          status: DeliveryStatus.DELIVERED,
          settlementId: null,
        },
        select: SELECT,
        take: MAX_ROWS,
      });
      if (rows.length === 0) {
        throw new BadRequestException(
          'Este repartidor no tiene entregas por rendir'
        );
      }

      const s = summarize(rows, driver.feeSharePercent);
      if (!s.netExpected.equals(round(input.expectedNet))) {
        throw new ConflictException(
          'Las entregas por rendir cambiaron mientras revisabas. Recarga y vuelve a intentarlo.'
        );
      }
      const received = round(input.cashReceived);
      // Mismo sentido que lo esperado: si el repartidor debe entregar, no se
      // puede registrar un pago al repartidor (y al revés).
      if (
        !received.isZero() &&
        !s.netExpected.isZero() &&
        received.isNegative() !== s.netExpected.isNegative()
      ) {
        throw new BadRequestException(
          s.netExpected.isNegative()
            ? 'El comercio le debe al repartidor: registra el pago como un monto negativo'
            : 'El repartidor debe entregar efectivo: el monto no puede ser negativo'
        );
      }
      const difference = received.minus(s.netExpected);
      if (!difference.isZero() && (!note || note.length < 5)) {
        throw new BadRequestException(
          'Hay una diferencia con lo esperado: explica el motivo (mínimo 5 caracteres)'
        );
      }

      const created = await tx.driverSettlement.create({
        data: {
          commerceId,
          driverId: input.driverId,
          cashExpected: s.cashExpected,
          driverEarnings: s.driverEarnings,
          feeSharePercent: s.feeSharePercent,
          netExpected: s.netExpected,
          cashReceived: received,
          difference,
          deliveriesCount: rows.length,
          note: note?.slice(0, 500),
          createdByUserId: userId,
        },
      });
      // Compuerta: solo se cierran las que siguen sin rendir.
      const claimed = await tx.delivery.updateMany({
        where: { id: { in: rows.map((r) => r.id) }, settlementId: null },
        data: { settlementId: created.id },
      });
      if (claimed.count !== rows.length) {
        throw new ConflictException(
          'Las entregas por rendir cambiaron mientras revisabas. Recarga y vuelve a intentarlo.'
        );
      }
      return created;
    });

    // El aviso vive en DeliveryService (dueño de las notificaciones del dominio).
    this.deliveries.notifyDriverSettlement(settlement).catch(() => null);
    return settlement;
  }

  /** Lo que el repartidor lleva encima sin rendir (para su propia pantalla). */
  async driverSummary(userId: string) {
    const driver = await this.prisma.driver.findUnique({
      where: { userId },
      select: { id: true, feeSharePercent: true },
    });
    if (!driver) {
      return {
        cashPending: '0.00',
        earnings: '0.00',
        netPending: '0.00',
        deliveriesCount: 0,
        cashCount: 0,
      };
    }
    const rows = await this.prisma.delivery.findMany({
      where: {
        driverId: driver.id,
        status: DeliveryStatus.DELIVERED,
        settlementId: null,
      },
      select: SELECT,
      take: MAX_ROWS,
    });
    const s = summarize(rows, driver.feeSharePercent);
    return {
      cashPending: s.cashExpected.toFixed(2),
      earnings: s.driverEarnings.toFixed(2),
      // Positivo: debe entregarlo al comercio. Negativo: el comercio se lo debe.
      netPending: s.netExpected.toFixed(2),
      deliveriesCount: s.deliveriesCount,
      cashCount: s.cashCount,
    };
  }
}
