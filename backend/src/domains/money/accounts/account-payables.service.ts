import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import {
  OPEN_ACCOUNT_STATUSES,
  overdueInfo,
  todayForDueDates,
} from './account-overdue.util';
import { PrismaService } from '../../../prisma/prisma.service';
import { ExchangeRatesService } from '../exchange-rates/exchange-rates.service';
import { CreatePayableDto } from './dto/create-payable.dto';
import { QueryAccountsDto } from './dto/query-accounts.dto';
import { AccountStatus } from '@prisma/client';
import { div, round } from '../../../common/money/money';

@Injectable()
export class AccountPayablesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly exchangeRates: ExchangeRatesService,
    private readonly i18n: I18nService
  ) {}

  async create(commerceId: string, userId: string, dto: CreatePayableDto) {
    if (dto.supplierId) {
      const supplier = await this.prisma.supplier.findFirst({
        where: { id: dto.supplierId, commerceId },
      });
      if (!supplier)
        throw new NotFoundException(this.i18n.t('accounts.supplier_not_found'));
    }

    if (dto.purchaseId) {
      const purchase = await this.prisma.purchase.findFirst({
        where: { id: dto.purchaseId, commerceId },
      });
      if (!purchase)
        throw new NotFoundException(this.i18n.t('accounts.purchase_not_found'));
    }

    if (dto.purchaseId) {
      // Una compra tiene a lo sumo una cuenta por pagar (purchaseId es único).
      const already = await this.prisma.accountPayable.findFirst({
        where: { purchaseId: dto.purchaseId, commerceId },
        select: { id: true },
      });
      if (already)
        throw new ConflictException(
          this.i18n.t('accounts.purchase_already_has_payable')
        );
    }

    const currencyCode = dto.currencyCode.toUpperCase();
    const resolved = await this.exchangeRates.resolveRateToUsd(currencyCode);
    if (!resolved) {
      throw new BadRequestException(
        this.i18n.t('accounts.invalid_exchange_rate', {
          args: { code: currencyCode },
        })
      );
    }

    return this.prisma.accountPayable.create({
      data: {
        commerceId,
        supplierId: dto.supplierId,
        purchaseId: dto.purchaseId,
        description: dto.description,
        amount: dto.amount,
        currencyCode,
        exchangeRateValue: resolved.rateToUsd,
        amountUsd: round(div(dto.amount, resolved.rateToUsd)),
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        createdBy: userId,
      },
      include: { supplier: { select: { id: true, name: true } } },
    });
  }

  async findAll(commerceId: string, query: QueryAccountsDto) {
    const where: any = { commerceId };
    if (query.status === AccountStatus.OVERDUE) {
      // "Vencidas" = abiertas con fecha anterior a hoy (el estado OVERDUE no
      // lo asigna nadie; ver account-overdue.util).
      where.status = { in: OPEN_ACCOUNT_STATUSES };
      where.dueDate = { lt: todayForDueDates() };
    } else if (query.status) {
      where.status = query.status;
    }

    const rows = await this.prisma.accountPayable.findMany({
      where,
      include: { supplier: { select: { id: true, name: true } } },
      orderBy: [{ status: 'asc' }, { dueDate: 'asc' }],
    });
    return rows.map((r) => ({ ...r, ...overdueInfo(r) }));
  }

  async findOne(id: string, commerceId: string) {
    const payable = await this.prisma.accountPayable.findFirst({
      where: { id, commerceId },
      include: { supplier: { select: { id: true, name: true } } },
    });
    if (!payable)
      throw new NotFoundException(this.i18n.t('accounts.payable_not_found'));
    return payable;
  }

  async markAsPaid(id: string, commerceId: string) {
    const payable = await this.findOne(id, commerceId);
    // Solo se paga lo abierto: antes se podía "pagar" una deuda cancelada o
    // volver a pagar una ya pagada (pisando la fecha de pago).
    if (!OPEN_ACCOUNT_STATUSES.includes(payable.status))
      throw new BadRequestException(this.i18n.t('accounts.payable_not_open'));
    return this.prisma.accountPayable.update({
      where: { id },
      data: { status: AccountStatus.PAID, paidAt: new Date() },
    });
  }

  async remove(id: string, commerceId: string) {
    await this.findOne(id, commerceId);
    await this.prisma.accountPayable.delete({ where: { id } });
    return { message: this.i18n.t('accounts.payable_deleted') };
  }
}
