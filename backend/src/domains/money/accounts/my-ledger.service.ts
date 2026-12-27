import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { toNumber } from '../../../common/money/money';
import { OPEN_ACCOUNT_STATUSES, overdueInfo } from './account-overdue.util';
import {
  receivableBalance,
  receivableBalanceUsd,
} from './account-receivables.service';
import { ledgerPhoneTail, verifiedContacts } from './ledger.util';

const MAX_DEBTS = 100;

export interface LedgerDebt {
  id: string;
  description: string;
  currencyCode: string;
  balance: number;
  balanceUsd: number;
  dueDate: Date | null;
  isOverdue: boolean;
  daysOverdue: number;
}

export interface LedgerStore {
  commerceId: string;
  commerceName: string;
  slug: string | null;
  totalUsd: number;
  debts: LedgerDebt[];
}

/**
 * «Mi libreta»: lo que una persona debe en los comercios que le fiaron. Solo
 * lectura y solo con teléfono o correo verificados, que es como se reconoce al
 * cliente en la libreta del comercio.
 */
@Injectable()
export class MyLedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async getMyLedger(userId: string, now = new Date()) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        phone: true,
        phoneVerifiedAt: true,
        email: true,
        emailVerified: true,
      },
    });
    const contacts = user
      ? verifiedContacts(user)
      : { phone: null, email: null };
    if (!contacts.phone && !contacts.email) {
      return { data: [] as LedgerStore[], totalUsd: 0, verified: false };
    }

    const customerIds = await this.customerIds(contacts);
    if (customerIds.length === 0) {
      return { data: [] as LedgerStore[], totalUsd: 0, verified: true };
    }

    const rows = await this.prisma.accountReceivable.findMany({
      where: {
        customerId: { in: customerIds },
        status: { in: OPEN_ACCOUNT_STATUSES },
      },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      take: MAX_DEBTS,
      select: {
        id: true,
        description: true,
        currencyCode: true,
        amount: true,
        paidAmount: true,
        amountUsd: true,
        dueDate: true,
        status: true,
        commerce: { select: { id: true, name: true, slug: true } },
      },
    });

    const stores = new Map<string, LedgerStore>();
    for (const r of rows) {
      const balance = toNumber(receivableBalance(r));
      if (balance <= 0) continue;
      const balanceUsd = toNumber(receivableBalanceUsd(r));
      const store = stores.get(r.commerce.id) ?? {
        commerceId: r.commerce.id,
        commerceName: r.commerce.name,
        slug: r.commerce.slug ?? null,
        totalUsd: 0,
        debts: [],
      };
      store.totalUsd = Math.round((store.totalUsd + balanceUsd) * 100) / 100;
      store.debts.push({
        id: r.id,
        description: r.description,
        currencyCode: r.currencyCode,
        balance,
        balanceUsd,
        dueDate: r.dueDate,
        ...overdueInfo(r, now),
      });
      stores.set(store.commerceId, store);
    }
    const data = [...stores.values()].sort((a, b) => b.totalUsd - a.totalUsd);
    const totalUsd =
      Math.round(data.reduce((s, x) => s + x.totalUsd, 0) * 100) / 100;
    return { data, totalUsd, verified: true };
  }

  /** Clientes de comercios activos cuyo teléfono o correo coincide con los verificados. */
  private async customerIds(contacts: {
    phone: string | null;
    email: string | null;
  }): Promise<string[]> {
    const ids = new Set<string>();
    if (contacts.phone) {
      const tail = ledgerPhoneTail(contacts.phone);
      // El teléfono del comercio es texto libre ("0412-123 4567"): se
      // compara por los 10 dígitos nacionales.
      const rows = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "customers"
        WHERE "isActive" = true AND "phone" IS NOT NULL
          AND right(regexp_replace("phone", '\\D', '', 'g'), 10) = ${tail}
        LIMIT 200`;
      rows.forEach((r) => ids.add(r.id));
    }
    if (contacts.email) {
      const rows = await this.prisma.customer.findMany({
        where: {
          isActive: true,
          email: { equals: contacts.email, mode: 'insensitive' },
        },
        select: { id: true },
        take: 200,
      });
      rows.forEach((r) => ids.add(r.id));
    }
    return [...ids];
  }
}
