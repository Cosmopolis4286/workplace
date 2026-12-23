import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import { Prisma, CashMovementType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  sub,
  sum,
  toDecimal,
  toNumber,
  type MoneyInput,
} from '../../../common/money/money';
import {
  caracasDayEndOf,
  caracasDayStartOf,
} from '../../../common/utils/caracas-date.util';
import { CommerceResolverService } from '../../../common/commerce-resolver/commerce-resolver.service';
import { OpenSessionDto } from './dto/open-session.dto';
import { CloseSessionDto } from './dto/close-session.dto';
import { CreateMovementDto } from './dto/create-movement.dto';
import { QuerySessionsDto } from './dto/query-sessions.dto';

@Injectable()
export class CashService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commerceResolver: CommerceResolverService,
    private readonly i18n: I18nService
  ) {}

  // ── Helpers ────────────────────────────────────────────────────────────────

  async getCommerceId(userId: string): Promise<string> {
    return this.commerceResolver.resolve(userId);
  }

  // Bloquea la fila de la sesión hasta el fin de la transacción: cierre y
  // movimientos se serializan, así una salida concurrente no puede pasar el
  // chequeo de saldo dos veces ni colarse en una sesión que se está cerrando.
  private async lockSession(tx: Prisma.TransactionClient, sessionId: string) {
    await tx.$queryRaw`SELECT id FROM cash_sessions WHERE id = ${sessionId} FOR UPDATE`;
  }

  // ── Sesión activa ──────────────────────────────────────────────────────────

  async hasOpenSession(commerceId: string): Promise<boolean> {
    const session = await this.prisma.cashSession.findFirst({
      where: { commerceId, status: 'OPEN' },
      select: { id: true },
    });
    return !!session;
  }

  async getCurrent(commerceId: string) {
    const session = await this.prisma.cashSession.findFirst({
      where: { commerceId, status: 'OPEN' },
      include: { movements: { orderBy: { createdAt: 'desc' } } },
    });
    if (!session) return null;

    const summary = await this.getSummary(commerceId, session);
    return { ...session, ...summary };
  }

  async open(commerceId: string, openedBy: string, dto: OpenSessionDto) {
    const existing = await this.prisma.cashSession.findFirst({
      where: { commerceId, status: 'OPEN' },
    });
    if (existing)
      throw new ConflictException(this.i18n.t('cash.session.already_open'));

    // El chequeo de arriba deja una ventana de carrera (dos requests
    // concurrentes pueden pasarlo antes de que cualquiera haga el create).
    // La garantía real es el índice único parcial
    // cash_sessions_commerceId_open_unique (WHERE status='OPEN') agregado en
    // la migración unique_open_cash_session_per_commerce — si la carrera
    // ocurre, el segundo create() falla con P2002 y lo traducimos al mismo
    // error legible en vez de dejar que caiga al 409 genérico del filtro global.
    try {
      return await this.prisma.cashSession.create({
        data: {
          commerceId,
          openedBy,
          openingAmount: dto.openingAmount,
          openingAmountVes: dto.openingAmountVes ?? 0,
          notes: dto.notes,
        },
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException(this.i18n.t('cash.session.already_open'));
      }
      throw e;
    }
  }

  async close(commerceId: string, closedBy: string, dto: CloseSessionDto) {
    // Lectura (ventas/movimientos → expectedAmount) y escritura (el update
    // que cierra la sesión) en una sola transacción: si quedaran separadas,
    // un CashMovement agregado entre el cálculo y el update dejaría la
    // sesión cerrada con un expectedAmount que ya no refleja lo que había en
    // el momento real del cierre — el "arqueo" quedaría mal calculado sin
    // que nada lo señale.
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.cashSession.findFirst({
        where: { commerceId, status: 'OPEN' },
      });
      if (!found)
        throw new NotFoundException(
          this.i18n.t('cash.session.no_open_session')
        );
      await this.lockSession(tx, found.id);
      // Releída ya con el lock: otro cierre pudo ganar la carrera.
      const session = await tx.cashSession.findFirst({
        where: { id: found.id, status: 'OPEN' },
      });
      if (!session)
        throw new NotFoundException(
          this.i18n.t('cash.session.no_open_session')
        );

      const { expectedAmount, expectedAmountVes } = await this.getSummary(
        commerceId,
        session,
        tx
      );
      const difference = sub(dto.countedAmount, expectedAmount);
      const vesCounted = dto.countedAmountVes !== undefined;

      return tx.cashSession.update({
        where: { id: session.id },
        data: {
          status: 'CLOSED',
          countedAmount: dto.countedAmount,
          expectedAmount,
          difference,
          ...(vesCounted
            ? {
                countedAmountVes: dto.countedAmountVes,
                expectedAmountVes,
                differenceVes: sub(
                  dto.countedAmountVes ?? 0,
                  expectedAmountVes
                ),
              }
            : {}),
          closedAt: new Date(),
          closedBy,
          closingNotes: dto.closingNotes,
        },
      });
    });
  }

  /**
   * Una venta en efectivo (USD) anotada sin señal puede llegar cuando la caja
   * donde se hizo ya cerró. Ese efectivo sí estaba en el cajón al contar, así
   * que el cierre salió con «sobrante»: se suma al esperado de esa sesión y se
   * recalcula la diferencia, dejando una nota. Si la hora de la venta no cae
   * en ninguna sesión cerrada (la sesión sigue abierta o no había caja), no
   * hace nada: el esperado de la sesión abierta ya la cuenta por `soldAt`.
   */
  async applyLateCashSale(
    tx: Prisma.TransactionClient,
    commerceId: string,
    soldAt: Date,
    amount: MoneyInput,
    currency: 'USD' | 'VES' = 'USD'
  ) {
    const closed = await tx.cashSession.findFirst({
      where: {
        commerceId,
        status: 'CLOSED',
        openedAt: { lte: soldAt },
        closedAt: { gte: soldAt },
      },
      orderBy: { closedAt: 'desc' },
    });
    if (!closed) return null;
    await this.lockSession(tx, closed.id);
    if (currency === 'VES') {
      // Solo se ajusta si ese cierre contó los bolívares; si no, no hay nada
      // que comparar.
      if (closed.countedAmountVes == null) return null;
      const expectedVes = sum([closed.expectedAmountVes ?? 0, amount]);
      const noteVes = `Venta de mostrador en Bs anotada sin señal (+${toNumber(amount).toFixed(2)} Bs) sumada al esperado después del cierre.`;
      return tx.cashSession.update({
        where: { id: closed.id },
        data: {
          expectedAmountVes: expectedVes,
          differenceVes: sub(closed.countedAmountVes, expectedVes),
          closingNotes: closed.closingNotes
            ? `${closed.closingNotes}\n${noteVes}`
            : noteVes,
        },
      });
    }
    const expected = sum([closed.expectedAmount ?? 0, amount]);
    const note = `Venta de mostrador anotada sin señal (+${toNumber(amount).toFixed(2)}) sumada al esperado después del cierre.`;
    return tx.cashSession.update({
      where: { id: closed.id },
      data: {
        expectedAmount: expected,
        difference: sub(closed.countedAmount ?? 0, expected),
        closingNotes: closed.closingNotes
          ? `${closed.closingNotes}\n${note}`
          : note,
      },
    });
  }

  // ── Movimientos manuales ────────────────────────────────────────────────────

  async addMovement(commerceId: string, dto: CreateMovementDto) {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.cashSession.findFirst({
        where: { commerceId, status: 'OPEN' },
      });
      if (!found)
        throw new NotFoundException(
          this.i18n.t('cash.session.no_open_session')
        );
      await this.lockSession(tx, found.id);
      const session = await tx.cashSession.findFirst({
        where: { id: found.id, status: 'OPEN' },
      });
      if (!session)
        throw new NotFoundException(
          this.i18n.t('cash.session.no_open_session')
        );

      // Una salida no puede ser mayor al efectivo que hay en caja: dejaría un
      // saldo negativo imposible y descuadraría el arqueo.
      const currency = dto.currency ?? 'USD';
      if (dto.type === 'WITHDRAWAL') {
        const { expectedAmount, expectedAmountVes } = await this.getSummary(
          commerceId,
          session,
          tx
        );
        const inCash = currency === 'VES' ? expectedAmountVes : expectedAmount;
        if (dto.amount > inCash) {
          const unit = currency === 'VES' ? 'Bs ' : '';
          throw new BadRequestException(
            `La salida (${unit}${dto.amount.toFixed(2)}) supera el efectivo en caja (${unit}${inCash.toFixed(2)})`
          );
        }
      }

      return tx.cashMovement.create({
        data: {
          commerceId,
          sessionId: session.id,
          type: dto.type,
          amount: dto.amount,
          currency,
          reason: dto.reason,
        },
      });
    });
  }

  // ── Historial ────────────────────────────────────────────────────────────

  async findAll(commerceId: string, query: QuerySessionsDto) {
    const { status, dateFrom, dateTo, page = 1, limit = 20 } = query;

    const where: any = { commerceId };
    if (status) where.status = status;
    if (dateFrom || dateTo) {
      where.openedAt = {};
      const from = dateFrom ? caracasDayStartOf(dateFrom) : null;
      const to = dateTo ? caracasDayEndOf(dateTo) : null;
      if (from) where.openedAt.gte = from;
      if (to) where.openedAt.lte = to;
    }

    const [data, total] = await Promise.all([
      this.prisma.cashSession.findMany({
        where,
        orderBy: { openedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.cashSession.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: string, commerceId: string) {
    const session = await this.prisma.cashSession.findFirst({
      where: { id, commerceId },
      include: { movements: { orderBy: { createdAt: 'desc' } } },
    });
    if (!session)
      throw new NotFoundException(this.i18n.t('cash.session.not_found'));
    return session;
  }

  // ── Cálculo de esperado ─────────────────────────────────────────────────────

  private async getSummary(
    commerceId: string,
    session: {
      id: string;
      openingAmount: MoneyInput;
      openingAmountVes?: MoneyInput;
      openedAt: Date;
    },
    client: Prisma.TransactionClient | PrismaService = this.prisma
  ) {
    const [cashSales, movements, otherSales, counterSales] = await Promise.all([
      client.order.aggregate({
        // El efectivo entra a la caja cuando la venta se completa (ver
        // OrdersService.update: no se puede entregar una venta en efectivo
        // sin caja abierta). Antes se contaban también los pedidos creados
        // pero aún sin entregar, inflando el esperado del arqueo, y se
        // omitían los creados antes de abrir pero entregados durante la sesión.
        where: {
          commerceId,
          paymentMethod: 'CASH',
          status: 'DELIVERED',
          completedAt: { gte: session.openedAt },
        },
        _sum: { total: true },
        _count: true,
      }),
      client.cashMovement.groupBy({
        by: ['type', 'currency'],
        where: { sessionId: session.id },
        _sum: { amount: true },
      }),
      // Informativo para el cierre: lo vendido por otros medios en el turno
      // (no entra al efectivo esperado).
      client.order.groupBy({
        by: ['paymentMethod'],
        where: {
          commerceId,
          paymentMethod: { not: 'CASH' },
          status: 'DELIVERED',
          completedAt: { gte: session.openedAt },
        },
        _sum: { total: true },
        _count: true,
      }),
      // Ventas de mostrador del turno (anotadas con `soldAt`, incluso sin
      // señal). La caja lleva dólares: las de Bs se informan aparte.
      client.counterSale.groupBy({
        by: ['currency', 'paymentMethod'],
        where: { commerceId, soldAt: { gte: session.openedAt } },
        _sum: { total: true },
        _count: true,
      }),
    ]);

    const movementsByType: Record<CashMovementType, Prisma.Decimal> = {
      INCOME: toDecimal(0),
      WITHDRAWAL: toDecimal(0),
    };
    const movementsVes: Record<CashMovementType, Prisma.Decimal> = {
      INCOME: toDecimal(0),
      WITHDRAWAL: toDecimal(0),
    };
    for (const m of movements) {
      // Los movimientos viejos no traen moneda: eran en dólares.
      const target = m.currency === 'VES' ? movementsVes : movementsByType;
      target[m.type] = sum([target[m.type], m._sum.amount ?? 0]);
    }

    const counterCash = counterSales.filter(
      (c) => c.currency === 'USD' && c.paymentMethod === 'CASH'
    );
    const counterCashTotal = sum(counterCash.map((c) => c._sum.total ?? 0));
    const counterCashCount = counterCash.reduce((n, c) => n + c._count, 0);
    const counterVes = counterSales.filter((c) => c.currency === 'VES');
    const counterVesCash = counterVes.filter((c) => c.paymentMethod === 'CASH');
    const expectedAmountVes = sub(
      sum([
        session.openingAmountVes ?? 0,
        ...counterVesCash.map((c) => c._sum.total ?? 0),
        movementsVes.INCOME,
      ]),
      movementsVes.WITHDRAWAL
    );
    const cashSalesTotal = toNumber(
      sum([cashSales._sum.total ?? 0, counterCashTotal])
    );
    const expectedAmount = sub(
      sum([session.openingAmount, cashSalesTotal, movementsByType.INCOME]),
      movementsByType.WITHDRAWAL
    );

    return {
      cashSalesTotal,
      cashSalesCount: cashSales._count + counterCashCount,
      counterSalesCash: {
        total: toNumber(counterCashTotal),
        count: counterCashCount,
      },
      // Efectivo y otros medios en bolívares: no entran al esperado en dólares.
      counterSalesVes: {
        total: toNumber(sum(counterVes.map((c) => c._sum.total ?? 0))),
        count: counterVes.reduce((n, c) => n + c._count, 0),
      },
      manualIncome: toNumber(movementsByType.INCOME),
      manualWithdrawals: toNumber(movementsByType.WITHDRAWAL),
      manualIncomeVes: toNumber(movementsVes.INCOME),
      manualWithdrawalsVes: toNumber(movementsVes.WITHDRAWAL),
      expectedAmount: toNumber(expectedAmount),
      // Efectivo esperado en bolívares: lo que había al abrir + ventas de
      // mostrador en Bs cobradas en efectivo ± movimientos manuales en Bs.
      expectedAmountVes: toNumber(expectedAmountVes),
      otherSales: [
        ...(otherSales ?? []).map((o) => ({
          method: o.paymentMethod as string,
          total: toNumber(o._sum.total ?? 0),
          count: o._count,
        })),
        ...counterSales
          .filter((c) => c.currency === 'USD' && c.paymentMethod !== 'CASH')
          .map((c) => ({
            method: c.paymentMethod as string,
            total: toNumber(c._sum.total ?? 0),
            count: c._count,
          })),
      ],
    };
  }
}
