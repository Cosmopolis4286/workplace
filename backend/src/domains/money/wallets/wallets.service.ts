import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import {
  EscrowEntityType,
  Prisma,
  Role,
  WalletTransactionType,
  WalletTransactionStatus,
} from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../../prisma/prisma.service';
import { RedisService } from '../../../redis/redis.service';
import { WalletPinService } from './wallet-pin.service';
import { WalletLimitsService } from './wallet-limits.service';
import { CreateWalletDto } from './dto/create-wallet.dto';
import { QueryWalletTransactionsDto } from './dto/query-wallet-transactions.dto';
import { DepositDto } from './dto/deposit.dto';
import { WithdrawDto } from './dto/withdraw.dto';
import { TransferDto } from './dto/transfer.dto';
import { PaymentDto } from './dto/payment.dto';
import { AdjustDto } from './dto/adjust.dto';
import { SetPinDto, ChangePinDto } from './dto/set-pin.dto';
import { ESCROW_SYSTEM_USER_EMAIL } from './escrow-system-user.const';
import { InsufficientEscrowFundsError } from './wallet.errors';
import {
  add,
  gt,
  lt,
  sqlNumeric,
  sub,
  toDecimal,
  toNumber,
  type MoneyInput,
} from '../../../common/money/money';
import {
  SERVICES_FACADE,
  type ServicesFacade,
} from '../../commerce-core/services/services.facade';

const ADMIN_ROLES: Role[] = [Role.SUPERADMIN, Role.ADMIN];
const IDEMPOTENCY_TTL = 60 * 60; // 1 hour

// Cómo se describe en los movimientos de wallet la operación a la que
// pertenece una garantía. Las referencias (ESCROW-HOLD/RELEASE/REFUND-{id})
// no cambian: son la clave de idempotencia y ya existen en producción.
function escrowSubject(entityType: EscrowEntityType, entityId: string) {
  return entityType === 'CATALOG_ORDER'
    ? {
        noun: 'pedido del catálogo',
        payment: 'Pago de pedido',
        ref: { catalogOrderId: entityId },
      }
    : {
        noun: 'solicitud de servicio',
        payment: 'Pago de servicio',
        ref: { serviceRequestId: entityId },
      };
}

@Injectable()
export class WalletsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly pinService: WalletPinService,
    private readonly limitsService: WalletLimitsService,
    // Resuelto perezosamente vía ModuleRef (no como provider inyectado) para
    // no declarar WalletsModule ↔ ServicesModule como imports circulares —
    // ese ciclo rompe la carga de módulos de Nest incluso con forwardRef()
    // porque el import estático de TypeScript entre los dos .module.ts ya
    // es circular a nivel de archivo. Ver retryPendingEscrowsForClient.
    private readonly moduleRef: ModuleRef
  ) {}

  // ─── Wallet CRUD ─────────────────────────────────────────────────────────────

  async ensureWalletForUser(userId: string, currency = 'USD') {
    const normalizedCurrency = this.normalizeCurrency(currency);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');

    return this.prisma.wallet.upsert({
      where: { userId },
      create: { userId, currency: normalizedCurrency },
      update: {},
      include: this.walletInclude(),
    });
  }

  async createForCurrentUser(userId: string, dto: CreateWalletDto) {
    if (dto.userId && dto.userId !== userId) {
      throw new ForbiddenException('Solo puedes crear tu propia billetera');
    }
    return this.ensureWalletForUser(userId, dto.currency);
  }

  async createForUser(
    targetUserId: string,
    dto: CreateWalletDto,
    actorRole: Role
  ) {
    this.assertAdmin(actorRole);
    return this.ensureWalletForUser(targetUserId, dto.currency);
  }

  async getCurrentUserWallet(userId: string) {
    const wallet = await this.prisma.wallet.findUnique({
      where: { userId },
      include: this.walletInclude(),
    });
    if (!wallet) throw new NotFoundException('Billetera no encontrada');

    const { pin: _, ...safeWallet } = wallet as any;
    return { ...safeWallet, hasPin: !!wallet.pin };
  }

  async getUserWallet(targetUserId: string, actorRole: Role) {
    this.assertAdmin(actorRole);
    const wallet = await this.prisma.wallet.findUnique({
      where: { userId: targetUserId },
      include: this.walletInclude(),
    });
    if (!wallet) throw new NotFoundException('Billetera no encontrada');
    const { pin: _, ...safeWallet } = wallet as any;
    return { ...safeWallet, hasPin: !!wallet.pin };
  }

  async listWallets(actorRole: Role, page = 1, limit = 20) {
    this.assertAdmin(actorRole);
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const skip = (safePage - 1) * safeLimit;

    const [rawData, total] = await Promise.all([
      this.prisma.wallet.findMany({
        skip,
        take: safeLimit,
        orderBy: { createdAt: 'desc' },
        include: this.walletInclude(),
      }),
      this.prisma.wallet.count(),
    ]);

    const data = rawData.map(({ pin: _, ...w }) => ({ ...w, hasPin: !!_ }));
    return {
      data,
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.ceil(total / safeLimit),
    };
  }

  // ─── PIN management ───────────────────────────────────────────────────────────

  async setPin(userId: string, dto: SetPinDto) {
    return this.pinService.setPin(userId, dto.pin);
  }

  async changePin(userId: string, dto: ChangePinDto) {
    return this.pinService.changePin(userId, dto.currentPin, dto.newPin);
  }

  async removePin(userId: string, dto: SetPinDto) {
    return this.pinService.removePin(userId, dto.pin);
  }

  // ─── Freeze / unfreeze (admin only) ──────────────────────────────────────────

  async freezeWallet(targetUserId: string, actorId: string, actorRole: Role) {
    this.assertAdmin(actorRole);
    const wallet = await this.prisma.wallet.findUnique({
      where: { userId: targetUserId },
    });
    if (!wallet) throw new NotFoundException('Billetera no encontrada');
    if (wallet.frozenAt)
      throw new BadRequestException('La billetera ya está congelada');

    return this.prisma.wallet.update({
      where: { id: wallet.id },
      data: { frozenAt: new Date(), frozenBy: actorId, status: 'SUSPENDED' },
      include: this.walletInclude(),
    });
  }

  async unfreezeWallet(targetUserId: string, actorRole: Role) {
    this.assertAdmin(actorRole);
    const wallet = await this.prisma.wallet.findUnique({
      where: { userId: targetUserId },
    });
    if (!wallet) throw new NotFoundException('Billetera no encontrada');
    if (!wallet.frozenAt)
      throw new BadRequestException('La billetera no está congelada');

    return this.prisma.wallet.update({
      where: { id: wallet.id },
      data: { frozenAt: null, frozenBy: null, status: 'ACTIVE' },
      include: this.walletInclude(),
    });
  }

  // ─── Limits ───────────────────────────────────────────────────────────────────

  async getMyLimits(userId: string, role: Role) {
    return this.limitsService.getLimitsStatus(userId, role);
  }

  // ─── Financial operations ─────────────────────────────────────────────────────

  // `retryEscrows: false`: quien acredita decide a qué garantía va el dinero
  // (pago de garantía por operación), así que no se dispara el reintento
  // general que retendría primero la solicitud pendiente más antigua.
  async deposit(
    userId: string,
    role: Role,
    dto: DepositDto,
    options: { retryEscrows?: boolean } = {}
  ) {
    if (dto.idempotencyKey) {
      const cached = await this.getIdempotent(
        dto.idempotencyKey,
        userId,
        'deposit'
      );
      if (cached) return cached;
    }

    const { wallet } = await this.getActiveWallet(userId);
    this.assertPositiveAmount(dto.amount);

    // Balance ceiling check against current balance (pre-transaction check; atomic guard inside tx)
    const limits = await this.limitsService.getLimitsFor(userId, role);
    await this.limitsService.assertBalanceLimit(
      userId,
      role,
      toNumber(add(wallet.balance, dto.amount))
    );

    const result = await this.prisma.$transaction(async (tx) => {
      // Atomic UPDATE: enforce ceiling inside the transaction to prevent race
      const [row] = await tx.$queryRaw<{ new_balance: Prisma.Decimal }[]>`
        UPDATE "wallets"
        SET balance = balance + ${sqlNumeric(dto.amount)}::numeric,
            "updatedAt" = NOW()
        WHERE id = ${wallet.id}
          AND balance + ${sqlNumeric(dto.amount)}::numeric <= ${sqlNumeric(limits.maxBalance)}::numeric
        RETURNING balance AS new_balance
      `;
      if (!row)
        throw new BadRequestException(
          'La operación superaría el límite de saldo permitido'
        );

      const transaction = await tx.walletTransaction.create({
        data: {
          walletId: wallet.id,
          userId,
          type: WalletTransactionType.CREDIT,
          status: WalletTransactionStatus.COMPLETED,
          amount: dto.amount,
          balanceAfter: row.new_balance,
          description: dto.description ?? 'Depósito',
          reference: dto.reference ?? dto.idempotencyKey,
          metadata: dto.metadata,
        },
      });
      return { wallet: { ...wallet, balance: row.new_balance }, transaction };
    });

    if (dto.idempotencyKey) {
      await this.setIdempotent(dto.idempotencyKey, userId, 'deposit', result);
    }

    // Fire-and-forget: si este depósito le da saldo suficiente a alguna
    // solicitud de servicio con escrow pendiente (PENDING_FUNDS), reintenta
    // la retención ahora en vez de esperar al cron de respaldo (hasta 1h).
    // Resuelto por nombre de clase (token implícito de Nest) vía ModuleRef en
    // vez de inyección normal — ver comentario en el constructor.
    if (options.retryEscrows !== false) {
      this.getServicesService()
        .retryPendingEscrowsForClient(userId)
        .catch(() => {});
    }

    return result;
  }

  private getServicesService(): ServicesFacade {
    return this.moduleRef.get(SERVICES_FACADE, { strict: false });
  }

  async withdraw(userId: string, role: Role, dto: WithdrawDto) {
    // Idempotency before PIN so a replay doesn't consume another PIN attempt
    if (dto.idempotencyKey) {
      const cached = await this.getIdempotent(
        dto.idempotencyKey,
        userId,
        'withdraw'
      );
      if (cached) return cached;
    }

    await this.pinService.verifyPin(userId, dto.pin);

    const { wallet } = await this.getActiveWallet(userId);
    this.assertPositiveAmount(dto.amount);
    this.assertSufficientFunds(wallet.balance, dto.amount);

    await Promise.all([
      this.limitsService.assertSingleTxLimit(userId, role, dto.amount),
      this.limitsService.assertDailyDebitLimit(userId, role, dto.amount),
      this.limitsService.assertMonthlyDebitLimit(userId, role, dto.amount),
    ]);

    const result = await this.prisma.$transaction(async (tx) => {
      // Atomic debit: WHERE balance >= amount prevents double-spend race
      const [row] = await tx.$queryRaw<{ new_balance: Prisma.Decimal }[]>`
        UPDATE "wallets"
        SET balance = balance - ${sqlNumeric(dto.amount)}::numeric,
            "updatedAt" = NOW()
        WHERE id = ${wallet.id}
          AND balance >= ${sqlNumeric(dto.amount)}::numeric
        RETURNING balance AS new_balance
      `;
      if (!row) throw new BadRequestException('Saldo insuficiente');

      const transaction = await tx.walletTransaction.create({
        data: {
          walletId: wallet.id,
          userId,
          type: WalletTransactionType.DEBIT,
          status: WalletTransactionStatus.COMPLETED,
          amount: dto.amount,
          balanceAfter: row.new_balance,
          description: dto.description ?? 'Retiro',
          reference: dto.reference ?? dto.idempotencyKey,
          metadata: dto.metadata,
        },
      });
      return { wallet: { ...wallet, balance: row.new_balance }, transaction };
    });

    // Record limits after commit — best-effort; loss is acceptable (limits are soft caps)
    await this.limitsService.recordDebit(userId, dto.amount);

    if (dto.idempotencyKey) {
      await this.setIdempotent(dto.idempotencyKey, userId, 'withdraw', result);
    }
    return result;
  }

  async transfer(senderId: string, role: Role, dto: TransferDto) {
    if (dto.recipientUserId === senderId) {
      throw new BadRequestException('No puedes transferirte fondos a ti mismo');
    }

    // PIN required
    await this.pinService.verifyPin(senderId, dto.pin);

    if (dto.idempotencyKey) {
      const cached = await this.getIdempotent(
        dto.idempotencyKey,
        senderId,
        'transfer'
      );
      if (cached) return cached;
    }

    this.assertPositiveAmount(dto.amount);
    const { wallet: senderWallet } = await this.getActiveWallet(senderId);
    this.assertSufficientFunds(senderWallet.balance, dto.amount);

    // Limits
    await Promise.all([
      this.limitsService.assertSingleTxLimit(senderId, role, dto.amount),
      this.limitsService.assertDailyDebitLimit(senderId, role, dto.amount),
      this.limitsService.assertMonthlyDebitLimit(senderId, role, dto.amount),
      this.limitsService.assertDailyTransferLimit(senderId, role),
    ]);

    // Generic error — don't reveal if recipient wallet exists
    const recipientWallet = await this.prisma.wallet.findUnique({
      where: { userId: dto.recipientUserId },
    });
    if (!recipientWallet || recipientWallet.status !== 'ACTIVE') {
      throw new BadRequestException(
        'No se pudo procesar la transferencia. Verifica el destinatario.'
      );
    }

    const ref = `TRF-${uuidv4().split('-')[0].toUpperCase()}-${Date.now()}`;

    const result = await this.prisma.$transaction(async (tx) => {
      // Atomic debit of sender: WHERE balance >= amount prevents double-spend race
      const [senderRow] = await tx.$queryRaw<{ new_balance: Prisma.Decimal }[]>`
        UPDATE "wallets"
        SET balance = balance - ${sqlNumeric(dto.amount)}::numeric,
            "updatedAt" = NOW()
        WHERE id = ${senderWallet.id}
          AND balance >= ${sqlNumeric(dto.amount)}::numeric
        RETURNING balance AS new_balance
      `;
      if (!senderRow) throw new BadRequestException('Saldo insuficiente');

      // Atomic credit of recipient
      const [recipientRow] = await tx.$queryRaw<
        { new_balance: Prisma.Decimal }[]
      >`
        UPDATE "wallets"
        SET balance = balance + ${sqlNumeric(dto.amount)}::numeric,
            "updatedAt" = NOW()
        WHERE id = ${recipientWallet.id}
        RETURNING balance AS new_balance
      `;

      const updatedSender = { ...senderWallet, balance: senderRow.new_balance };
      const updatedRecipient = {
        ...recipientWallet,
        balance: recipientRow.new_balance,
      };
      const [debit, credit] = await Promise.all([
        tx.walletTransaction.create({
          data: {
            walletId: senderWallet.id,
            userId: senderId,
            type: WalletTransactionType.DEBIT,
            status: WalletTransactionStatus.COMPLETED,
            amount: dto.amount,
            balanceAfter: updatedSender.balance,
            description: dto.description ?? 'Transferencia enviada',
            reference: ref,
            metadata: { recipientUserId: dto.recipientUserId, ...dto.metadata },
          },
        }),
        tx.walletTransaction.create({
          data: {
            walletId: recipientWallet.id,
            userId: dto.recipientUserId,
            type: WalletTransactionType.CREDIT,
            status: WalletTransactionStatus.COMPLETED,
            amount: dto.amount,
            balanceAfter: updatedRecipient.balance,
            description: dto.description ?? 'Transferencia recibida',
            reference: ref,
            metadata: { senderUserId: senderId, ...dto.metadata },
          },
        }),
      ]);
      return {
        reference: ref,
        sender: { wallet: updatedSender, transaction: debit },
        recipient: { wallet: updatedRecipient, transaction: credit },
      };
    });

    await Promise.all([
      this.limitsService.recordDebit(senderId, dto.amount),
      this.limitsService.recordTransfer(senderId),
    ]);

    if (dto.idempotencyKey) {
      await this.setIdempotent(
        dto.idempotencyKey,
        senderId,
        'transfer',
        result
      );
    }
    return result;
  }

  async payment(userId: string, role: Role, dto: PaymentDto) {
    // Idempotency before PIN so a replay doesn't consume another PIN attempt
    if (dto.idempotencyKey) {
      const cached = await this.getIdempotent(
        dto.idempotencyKey,
        userId,
        'payment'
      );
      if (cached) return cached;
    }

    await this.pinService.verifyPin(userId, dto.pin);

    const { wallet } = await this.getActiveWallet(userId);
    this.assertPositiveAmount(dto.amount);
    this.assertSufficientFunds(wallet.balance, dto.amount);

    await Promise.all([
      this.limitsService.assertSingleTxLimit(userId, role, dto.amount),
      this.limitsService.assertDailyDebitLimit(userId, role, dto.amount),
    ]);

    const ref = dto.orderId
      ? `PAY-ORDER-${dto.orderId}`
      : dto.serviceRequestId
        ? `PAY-SVC-${dto.serviceRequestId}`
        : `PAY-${Date.now()}`;

    const result = await this.prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ new_balance: Prisma.Decimal }[]>`
        UPDATE "wallets"
        SET balance = balance - ${sqlNumeric(dto.amount)}::numeric,
            "updatedAt" = NOW()
        WHERE id = ${wallet.id}
          AND balance >= ${sqlNumeric(dto.amount)}::numeric
        RETURNING balance AS new_balance
      `;
      if (!row) throw new BadRequestException('Saldo insuficiente');

      const transaction = await tx.walletTransaction.create({
        data: {
          walletId: wallet.id,
          userId,
          type: WalletTransactionType.DEBIT,
          status: WalletTransactionStatus.COMPLETED,
          amount: dto.amount,
          balanceAfter: row.new_balance,
          description: dto.description ?? 'Pago con billetera',
          reference: ref,
          metadata: {
            orderId: dto.orderId,
            serviceRequestId: dto.serviceRequestId,
            ...dto.metadata,
          },
        },
      });
      return { wallet: { ...wallet, balance: row.new_balance }, transaction };
    });

    await this.limitsService.recordDebit(userId, dto.amount);

    if (dto.idempotencyKey) {
      await this.setIdempotent(dto.idempotencyKey, userId, 'payment', result);
    }
    return result;
  }

  // Débito de comisión de plataforma iniciado por el sistema — no requiere PIN.
  // Usa UPDATE ... RETURNING con GREATEST para que el clamp a 0 sea atómico
  // en la DB (elimina el race entre SELECT y UPDATE que tenía el patrón anterior).
  // Si el saldo es insuficiente, el monto real adeudado queda en metadata.feeOwed.
  // Autocrea el wallet si el proveedor/comercio/conductor aún no tiene uno.
  async chargePlatformFee(
    userId: string,
    amount: MoneyInput,
    reference: string,
    metadata: Record<string, unknown>
  ) {
    this.assertPositiveAmount(amount);
    const wallet = await this.ensureWalletForUser(userId);

    return this.prisma.$transaction(async (tx) => {
      // CTE captures balance BEFORE the update so prev_balance is always correct
      const [row] = await tx.$queryRaw<
        { new_balance: Prisma.Decimal; prev_balance: Prisma.Decimal | null }[]
      >`
        WITH prev AS (SELECT balance FROM "wallets" WHERE id = ${wallet.id})
        UPDATE "wallets"
        SET balance = GREATEST(balance - ${sqlNumeric(amount)}::numeric, 0),
            "updatedAt" = NOW()
        WHERE id = ${wallet.id}
        RETURNING balance AS new_balance, (SELECT balance FROM prev) AS prev_balance
      `;

      const prevBalance = row.prev_balance ?? 0;
      const actualCharged = lt(prevBalance, amount)
        ? toDecimal(prevBalance)
        : toDecimal(amount);
      const unpaid = sub(amount, actualCharged);

      const transaction = await tx.walletTransaction.create({
        data: {
          walletId: wallet.id,
          userId,
          type: WalletTransactionType.DEBIT,
          status: WalletTransactionStatus.COMPLETED,
          amount: actualCharged,
          balanceAfter: row.new_balance,
          description: 'Comisión de plataforma',
          reference,
          metadata: {
            ...metadata,
            feeOwed: toNumber(amount),
            unpaidAmount: gt(unpaid, 0) ? toNumber(unpaid) : undefined,
          } as any,
        },
      });

      return { wallet: { ...wallet, balance: row.new_balance }, transaction };
    });
  }

  // ─── Escrow (garantía de plataforma para ServiceRequest) ──────────────────────

  private escrowSystemUserId: string | null = null;

  // Resuelve (y crea perezosamente si no existe) el usuario de sistema cuya
  // wallet intermedia los fondos retenidos. Cacheado en memoria: el id es
  // estable una vez creado, no hace falta ir a la DB en cada retención.
  private async ensureEscrowSystemUserId(): Promise<string> {
    if (this.escrowSystemUserId) return this.escrowSystemUserId;

    let user = await this.prisma.user.findUnique({
      where: { email: ESCROW_SYSTEM_USER_EMAIL },
      select: { id: true },
    });
    if (!user) {
      const hashedPassword = await bcrypt.hash(uuidv4(), 12);
      user = await this.prisma.user.create({
        data: {
          email: ESCROW_SYSTEM_USER_EMAIL,
          password: hashedPassword,
          firstName: 'Escrow',
          lastName: 'Sistema',
          // Cuenta técnica: sin rol de admin (no aparece entre los admins ni
          // hereda sus permisos) y desactivada (nadie puede iniciar sesión
          // con ella). Los movimientos de garantía no dependen de ninguna
          // de las dos cosas.
          role: Role.NORMAL,
          userType: 'APP',
          isActive: false,
          emailVerified: true,
        },
        select: { id: true },
      });
    }
    this.escrowSystemUserId = user.id;
    return user.id;
  }

  // ─── Reconciliación (admin) ────────────────────────────────────────────────
  // Compara el saldo real de la wallet de plataforma contra lo que
  // debería haber según las ServiceRequest con escrowStatus=HELD. Sin esto,
  // un admin no tiene forma de auditar que la plataforma no está
  // "perdiendo" (o reteniendo de más) dinero de clientes en garantía.
  async getEscrowReconciliation(actorRole: Role) {
    this.assertAdmin(actorRole);

    const systemUserId = await this.ensureEscrowSystemUserId();
    const systemWallet = await this.ensureWalletForUser(systemUserId);

    // Fuente: la tabla Escrow, que cubre solicitudes de servicio Y pedidos
    // de catálogo. Antes solo se sumaban ServiceRequest en HELD, así que
    // cualquier garantía de catálogo, en disputa o comisión retenida se
    // veía como descuadre permanente.
    const [byStatus, retainedRows] = await Promise.all([
      this.prisma.escrow.groupBy({
        by: ['status'],
        where: { status: { in: ['HELD', 'DISPUTED', 'PENDING_FUNDS'] } },
        _sum: { amount: true },
        _count: true,
      }),
      // Comisiones retenidas: de cada garantía cerrada, lo que entró a la
      // wallet de sistema menos lo que salió (liberado + reembolsado). Esa
      // diferencia es ingreso de la plataforma que sigue en esta wallet.
      this.prisma.$queryRaw<{ retained: Prisma.Decimal | null }[]>`
        WITH closed AS (
          SELECT "entityId", amount FROM "escrows"
          WHERE status IN ('RELEASED', 'REFUNDED')
        )
        SELECT
          (SELECT COALESCE(SUM(amount), 0) FROM closed)
          - (
            SELECT COALESCE(SUM(t.amount), 0)
            FROM "wallet_transactions" t
            JOIN closed c
              ON t.reference IN (
                'ESCROW-RELEASE-' || c."entityId",
                'ESCROW-REFUND-' || c."entityId"
              )
            WHERE t."walletId" = ${systemWallet.id} AND t.type = 'DEBIT'
          ) AS retained
      `,
    ]);

    const sumOf = (...statuses: string[]) =>
      byStatus
        .filter((r) => statuses.includes(r.status))
        .reduce((acc, r) => add(acc, r._sum.amount ?? 0), toDecimal(0));
    const countOf = (...statuses: string[]) =>
      byStatus
        .filter((r) => statuses.includes(r.status))
        .reduce((acc, r) => acc + r._count, 0);

    // En disputa el dinero sigue en la wallet de sistema hasta que un admin
    // la resuelva. PENDING_FUNDS es dinero que el cliente no depositó: no
    // está en la wallet, se reporta aparte como referencia.
    const heldTotal = sumOf('HELD', 'DISPUTED');
    const retainedFeesTotal = toDecimal(retainedRows[0]?.retained ?? 0);
    const actualBalance = systemWallet.balance;
    const expectedBalance = add(heldTotal, retainedFeesTotal);
    const discrepancy = toNumber(sub(actualBalance, expectedBalance));

    return {
      systemWalletBalance: toNumber(actualBalance),
      heldTotal: toNumber(heldTotal),
      heldCount: countOf('HELD', 'DISPUTED'),
      retainedFeesTotal: toNumber(retainedFeesTotal),
      expectedBalance: toNumber(expectedBalance),
      pendingFundsTotal: toNumber(sumOf('PENDING_FUNDS')),
      pendingFundsCount: countOf('PENDING_FUNDS'),
      discrepancy,
      isBalanced: Math.abs(discrepancy) < 0.01,
    };
  }

  // Retiene el monto total del cliente en la wallet de plataforma cuando el
  // proveedor fija el precio de una solicitud con hasEscrow=true. Atómico:
  // débito del cliente + crédito a la wallet de plataforma en una transacción.
  // Lanza BadRequestException si el cliente no tiene saldo suficiente — el
  // caller (services.service.ts) es responsable de dejar la solicitud en
  // escrowStatus=PENDING_FUNDS y disparar la notificación/reintento.
  // `referenceOverride` permite distinguir en el libro de movimientos una
  // retención inicial (ESCROW-HOLD-{id}) de un aumento de precio aprobado
  // (ESCROW-HOLD-INCREASE-{proposalId}) — ver ServicesService.approvePriceChangeProposal.
  async holdEscrow(
    clientUserId: string,
    amount: MoneyInput,
    serviceRequestId: string,
    referenceOverride?: string,
    entityType: EscrowEntityType = 'SERVICE_REQUEST'
  ) {
    this.assertPositiveAmount(amount);
    const subject = escrowSubject(entityType, serviceRequestId);
    // La billetera ya no se crea para recargar: un cliente sin billetera es
    // un cliente con saldo 0, así que la garantía queda PENDING_FUNDS (se
    // paga por operación) en vez de fallar la transición del proveedor.
    await this.ensureWalletForUser(clientUserId);
    const { wallet: clientWallet } = await this.getActiveWallet(clientUserId);
    if (lt(clientWallet.balance, amount)) {
      throw new InsufficientEscrowFundsError(
        'Saldo insuficiente para retener la garantía'
      );
    }

    const systemUserId = await this.ensureEscrowSystemUserId();
    const systemWallet = await this.ensureWalletForUser(systemUserId);
    const ref = referenceOverride ?? `ESCROW-HOLD-${serviceRequestId}`;

    return this.prisma.$transaction(async (tx) => {
      // La wallet de sistema serializa las retenciones que comparten referencia.
      // Así, un reintento concurrente observa el par de movimientos ya creado
      // antes de volver a debitar al cliente.
      await tx.$queryRaw`
        SELECT id FROM "wallets" WHERE id = ${systemWallet.id} FOR UPDATE
      `;
      const [clientExisting, systemExisting] = await Promise.all([
        tx.walletTransaction.findFirst({
          where: {
            walletId: clientWallet.id,
            reference: ref,
            type: WalletTransactionType.DEBIT,
          },
        }),
        tx.walletTransaction.findFirst({
          where: {
            walletId: systemWallet.id,
            reference: ref,
            type: WalletTransactionType.CREDIT,
          },
        }),
      ]);
      if (clientExisting || systemExisting) {
        if (
          clientExisting &&
          systemExisting &&
          clientExisting.userId === clientUserId &&
          clientExisting.amount.equals(toDecimal(amount)) &&
          systemExisting.amount.equals(toDecimal(amount))
        ) {
          // replayed: el dinero ya se había retenido con esta referencia.
          return { transaction: systemExisting, replayed: true as const };
        }
        throw new ConflictException(
          'La retención existe parcialmente o con otro importe; requiere conciliación'
        );
      }

      const [clientRow] = await tx.$queryRaw<{ new_balance: Prisma.Decimal }[]>`
        UPDATE "wallets"
        SET balance = balance - ${sqlNumeric(amount)}::numeric,
            "updatedAt" = NOW()
        WHERE id = ${clientWallet.id}
          AND balance >= ${sqlNumeric(amount)}::numeric
        RETURNING balance AS new_balance
      `;
      if (!clientRow)
        throw new InsufficientEscrowFundsError(
          'Saldo insuficiente para retener la garantía'
        );

      const [systemRow] = await tx.$queryRaw<{ new_balance: Prisma.Decimal }[]>`
        UPDATE "wallets"
        SET balance = balance + ${sqlNumeric(amount)}::numeric,
            "updatedAt" = NOW()
        WHERE id = ${systemWallet.id}
        RETURNING balance AS new_balance
      `;

      await tx.walletTransaction.create({
        data: {
          walletId: clientWallet.id,
          userId: clientUserId,
          type: WalletTransactionType.DEBIT,
          status: WalletTransactionStatus.COMPLETED,
          amount,
          balanceAfter: clientRow.new_balance,
          description: `Garantía retenida para ${subject.noun}`,
          reference: ref,
          metadata: subject.ref,
        },
      });
      const systemTransaction = await tx.walletTransaction.create({
        data: {
          walletId: systemWallet.id,
          userId: systemUserId,
          type: WalletTransactionType.CREDIT,
          status: WalletTransactionStatus.COMPLETED,
          amount,
          balanceAfter: systemRow.new_balance,
          description: 'Garantía retenida (intermediación)',
          reference: ref,
          metadata: { ...subject.ref, clientUserId },
        },
      });

      return { transaction: systemTransaction };
    });
  }

  // Libera el escrow al proveedor cuando el cliente confirma la finalización.
  // El monto liberado ya debe venir neto de la comisión de plataforma (el
  // caller resta platformFeeAmount antes de invocar esto) — la comisión en sí
  // se cobra aparte vía chargeProviderFee, no se duplica acá.
  async releaseEscrow(
    serviceRequestId: string,
    providerId: string,
    amount: MoneyInput,
    entityType: EscrowEntityType = 'SERVICE_REQUEST'
  ) {
    this.assertPositiveAmount(amount);
    const subject = escrowSubject(entityType, serviceRequestId);
    const systemUserId = await this.ensureEscrowSystemUserId();
    const systemWallet = await this.ensureWalletForUser(systemUserId);
    const providerWallet = await this.ensureWalletForUser(providerId);
    const ref = `ESCROW-RELEASE-${serviceRequestId}`;
    const decimalAmount = toDecimal(amount);

    return this.prisma.$transaction(async (tx) => {
      // Serializa todos los movimientos de escrow en la wallet de sistema.
      // La referencia determinista permite reconocer reintentos tras timeout.
      await tx.$queryRaw`
        SELECT id FROM "wallets" WHERE id = ${systemWallet.id} FOR UPDATE
      `;
      const [systemExisting, providerExisting] = await Promise.all([
        tx.walletTransaction.findFirst({
          where: {
            walletId: systemWallet.id,
            reference: ref,
            type: WalletTransactionType.DEBIT,
          },
        }),
        tx.walletTransaction.findFirst({
          where: {
            walletId: providerWallet.id,
            reference: ref,
            type: WalletTransactionType.CREDIT,
          },
        }),
      ]);
      if (systemExisting || providerExisting) {
        if (
          systemExisting &&
          providerExisting &&
          systemExisting.amount.equals(decimalAmount) &&
          providerExisting.amount.equals(decimalAmount) &&
          providerExisting.userId === providerId
        ) {
          return { transaction: providerExisting };
        }
        throw new ConflictException(
          'El movimiento de escrow existe parcialmente o con otro importe; requiere conciliación'
        );
      }

      const [systemRow] = await tx.$queryRaw<{ new_balance: Prisma.Decimal }[]>`
        UPDATE "wallets"
        SET balance = balance - ${sqlNumeric(amount)}::numeric,
            "updatedAt" = NOW()
        WHERE id = ${systemWallet.id}
          AND balance >= ${sqlNumeric(amount)}::numeric
        RETURNING balance AS new_balance
      `;
      if (!systemRow) {
        throw new BadRequestException(
          'Saldo retenido insuficiente para liberar el escrow; requiere conciliación'
        );
      }
      const [providerRow] = await tx.$queryRaw<
        { new_balance: Prisma.Decimal }[]
      >`
        UPDATE "wallets"
        SET balance = balance + ${sqlNumeric(amount)}::numeric,
            "updatedAt" = NOW()
        WHERE id = ${providerWallet.id}
        RETURNING balance AS new_balance
      `;
      if (!providerRow) {
        throw new NotFoundException('Wallet del proveedor no encontrada');
      }

      await tx.walletTransaction.create({
        data: {
          walletId: systemWallet.id,
          userId: systemUserId,
          type: WalletTransactionType.DEBIT,
          status: WalletTransactionStatus.COMPLETED,
          amount,
          balanceAfter: systemRow.new_balance,
          description: 'Garantía liberada (intermediación)',
          reference: ref,
          metadata: { ...subject.ref, providerId },
        },
      });
      const providerTransaction = await tx.walletTransaction.create({
        data: {
          walletId: providerWallet.id,
          userId: providerId,
          type: WalletTransactionType.CREDIT,
          status: WalletTransactionStatus.COMPLETED,
          amount,
          balanceAfter: providerRow.new_balance,
          description: `${subject.payment} (garantía liberada)`,
          reference: ref,
          metadata: subject.ref,
        },
      });

      return { transaction: providerTransaction };
    });
  }

  // Reembolsa el escrow al cliente (cancelación/rechazo de la solicitud).
  async refundEscrow(
    serviceRequestId: string,
    clientUserId: string,
    amount: MoneyInput,
    entityType: EscrowEntityType = 'SERVICE_REQUEST'
  ) {
    this.assertPositiveAmount(amount);
    const subject = escrowSubject(entityType, serviceRequestId);
    const systemUserId = await this.ensureEscrowSystemUserId();
    const systemWallet = await this.ensureWalletForUser(systemUserId);
    const clientWallet = await this.ensureWalletForUser(clientUserId);
    const ref = `ESCROW-REFUND-${serviceRequestId}`;
    const decimalAmount = toDecimal(amount);

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM "wallets" WHERE id = ${systemWallet.id} FOR UPDATE
      `;
      const [systemExisting, clientExisting] = await Promise.all([
        tx.walletTransaction.findFirst({
          where: {
            walletId: systemWallet.id,
            reference: ref,
            type: WalletTransactionType.DEBIT,
          },
        }),
        tx.walletTransaction.findFirst({
          where: {
            walletId: clientWallet.id,
            reference: ref,
            type: WalletTransactionType.CREDIT,
          },
        }),
      ]);
      if (systemExisting || clientExisting) {
        if (
          systemExisting &&
          clientExisting &&
          systemExisting.amount.equals(decimalAmount) &&
          clientExisting.amount.equals(decimalAmount) &&
          clientExisting.userId === clientUserId
        ) {
          return { transaction: clientExisting };
        }
        throw new ConflictException(
          'El movimiento de escrow existe parcialmente o con otro importe; requiere conciliación'
        );
      }

      const [systemRow] = await tx.$queryRaw<{ new_balance: Prisma.Decimal }[]>`
        UPDATE "wallets"
        SET balance = balance - ${sqlNumeric(amount)}::numeric,
            "updatedAt" = NOW()
        WHERE id = ${systemWallet.id}
          AND balance >= ${sqlNumeric(amount)}::numeric
        RETURNING balance AS new_balance
      `;
      if (!systemRow) {
        throw new BadRequestException(
          'Saldo retenido insuficiente para reembolsar el escrow; requiere conciliación'
        );
      }
      const [clientRow] = await tx.$queryRaw<{ new_balance: Prisma.Decimal }[]>`
        UPDATE "wallets"
        SET balance = balance + ${sqlNumeric(amount)}::numeric,
            "updatedAt" = NOW()
        WHERE id = ${clientWallet.id}
        RETURNING balance AS new_balance
      `;
      if (!clientRow) {
        throw new NotFoundException('Wallet del cliente no encontrada');
      }

      await tx.walletTransaction.create({
        data: {
          walletId: systemWallet.id,
          userId: systemUserId,
          type: WalletTransactionType.DEBIT,
          status: WalletTransactionStatus.COMPLETED,
          amount,
          balanceAfter: systemRow.new_balance,
          description: 'Reembolso de garantía (intermediación)',
          reference: ref,
          metadata: { ...subject.ref, clientUserId },
        },
      });
      const clientTransaction = await tx.walletTransaction.create({
        data: {
          walletId: clientWallet.id,
          userId: clientUserId,
          type: WalletTransactionType.CREDIT,
          status: WalletTransactionStatus.COMPLETED,
          amount,
          balanceAfter: clientRow.new_balance,
          description: 'Garantía reembolsada',
          reference: ref,
          metadata: subject.ref,
        },
      });

      return { transaction: clientTransaction };
    });
  }

  async adjust(
    targetUserId: string,
    actorId: string,
    actorRole: Role,
    dto: AdjustDto
  ) {
    // Con retiros reales, acreditar saldo es crear dinero que sale a un
    // banco: solo SUPERADMIN, y nunca sobre su propia billetera.
    if (actorRole !== Role.SUPERADMIN) {
      throw new ForbiddenException(
        'Solo un SUPERADMIN puede ajustar saldos manualmente'
      );
    }
    if (targetUserId === actorId) {
      throw new ForbiddenException(
        'No puedes ajustar el saldo de tu propia billetera'
      );
    }
    const { wallet } = await this.getActiveWallet(targetUserId);
    this.assertPositiveAmount(dto.amount);
    // El motivo es obligatorio: un ajuste manual mueve dinero real sin que
    // medie una transacción de negocio (orden, escrow, etc.) — sin motivo
    // registrado, auditar por qué se movió queda imposible después.
    if (!dto.description?.trim()) {
      throw new BadRequestException('El motivo del ajuste es obligatorio');
    }

    const isCredit = dto.type === WalletTransactionType.CREDIT;
    const delta = isCredit ? dto.amount : -dto.amount;

    return this.prisma.$transaction(async (tx) => {
      // UPDATE atómico relativo al saldo actual (no "leer y sobrescribir"):
      // un movimiento concurrente no se pierde, y un débito nunca deja el
      // saldo en negativo.
      const [row] = await tx.$queryRaw<{ new_balance: Prisma.Decimal }[]>`
        UPDATE "wallets"
        SET balance = balance + ${sqlNumeric(delta)}::numeric,
            "updatedAt" = NOW()
        WHERE id = ${wallet.id}
          AND balance + ${sqlNumeric(delta)}::numeric >= 0
        RETURNING balance AS new_balance
      `;
      if (!row) {
        throw new BadRequestException('El ajuste dejaría el saldo en negativo');
      }
      const transaction = await tx.walletTransaction.create({
        data: {
          walletId: wallet.id,
          userId: targetUserId,
          type: WalletTransactionType.ADJUSTMENT,
          status: WalletTransactionStatus.COMPLETED,
          amount: dto.amount,
          balanceAfter: row.new_balance,
          description: dto.description.trim(),
          metadata: { adminId: actorId, direction: dto.type, ...dto.metadata },
        },
      });
      return {
        wallet: { ...wallet, balance: row.new_balance },
        transaction,
      };
    });
  }

  // ─── Transactions list ────────────────────────────────────────────────────────

  async listCurrentUserTransactions(
    userId: string,
    query: QueryWalletTransactionsDto
  ) {
    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    if (!wallet) throw new NotFoundException('Billetera no encontrada');
    return this.listTransactions(wallet.id, userId, query);
  }

  async listUserTransactions(
    targetUserId: string,
    actorRole: Role,
    query: QueryWalletTransactionsDto
  ) {
    this.assertAdmin(actorRole);
    const wallet = await this.prisma.wallet.findUnique({
      where: { userId: targetUserId },
    });
    if (!wallet) throw new NotFoundException('Billetera no encontrada');
    return this.listTransactions(wallet.id, targetUserId, query);
  }

  private async listTransactions(
    walletId: string,
    userId: string,
    query: QueryWalletTransactionsDto
  ) {
    const page = Math.max(1, parseInt(query.page ?? '1'));
    const limit = Math.min(50, Math.max(1, parseInt(query.limit ?? '20')));
    const skip = (page - 1) * limit;
    const where: {
      walletId: string;
      userId: string;
      type?: WalletTransactionType;
    } = { walletId, userId };
    if (query.type) where.type = query.type;

    const [data, total] = await Promise.all([
      this.prisma.walletTransaction.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.walletTransaction.count({ where }),
    ]);
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  // ─── Idempotency ──────────────────────────────────────────────────────────────

  private idempotentKey(key: string, userId: string, op: string) {
    return `wallet:idempotent:${op}:${userId}:${key}`;
  }

  private async getIdempotent(
    key: string,
    userId: string,
    op: string
  ): Promise<any | null> {
    const raw = await this.redis.get(this.idempotentKey(key, userId, op));
    return raw ? JSON.parse(raw) : null;
  }

  private async setIdempotent(
    key: string,
    userId: string,
    op: string,
    result: any
  ) {
    await this.redis.setex(
      this.idempotentKey(key, userId, op),
      IDEMPOTENCY_TTL,
      JSON.stringify(result)
    );
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────────

  private async getActiveWallet(userId: string) {
    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    if (!wallet)
      throw new NotFoundException('Billetera no encontrada. Crea una primero.');
    if (wallet.frozenAt)
      throw new BadRequestException(
        'La billetera está congelada por el administrador.'
      );
    if (wallet.status === 'SUSPENDED')
      throw new BadRequestException('La billetera está suspendida.');
    if (wallet.status === 'CLOSED')
      throw new BadRequestException('La billetera está cerrada.');
    return { wallet };
  }

  private walletInclude() {
    return {
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          role: true,
        },
      },
      _count: { select: { transactions: true } },
    };
  }

  private normalizeCurrency(currency: string) {
    const normalized = currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(normalized)) {
      throw new BadRequestException(
        'La moneda debe usar código ISO de 3 letras'
      );
    }
    return normalized;
  }

  private assertAdmin(role: Role) {
    if (!ADMIN_ROLES.includes(role)) {
      throw new ForbiddenException(
        'No tienes permisos para gestionar billeteras de otros usuarios'
      );
    }
  }

  private assertPositiveAmount(amount: MoneyInput) {
    if (amount == null || !gt(amount, 0))
      throw new BadRequestException('El monto debe ser mayor a cero');
  }

  private assertSufficientFunds(balance: MoneyInput, amount: MoneyInput) {
    if (lt(balance, amount))
      throw new BadRequestException('Saldo insuficiente');
  }
}
