import { BadRequestException } from '@nestjs/common';
import {
  sub,
  sum,
  toNumber,
  type MoneyInput,
} from '../../../common/money/money';
import {
  caracasDayStartOf,
  caracasYmdOf,
} from '../../../common/utils/caracas-date.util';

/** `AAAA-MM-DD` → [inicio, fin) del día de Caracas. */
export function dayRange(date: string): { ymd: string; from: Date; to: Date } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new BadRequestException('Fecha inválida (usa AAAA-MM-DD)');
  }
  const ymd = caracasYmdOf(date);
  const from = ymd ? caracasDayStartOf(ymd) : null;
  if (!ymd || !from) throw new BadRequestException('Fecha inválida');
  return { ymd, from, to: new Date(from.getTime() + 24 * 60 * 60 * 1000) };
}

export interface DayCloseInput {
  orders: { method: string; total: MoneyInput; count: number }[];
  counter: {
    currency: string;
    method: string;
    total: MoneyInput;
    count: number;
  }[];
  purchases: MoneyInput;
  expenses: MoneyInput;
  lossesCostUsd: MoneyInput;
  lossesCount: number;
  cashSessions: {
    closedAt: Date;
    difference: MoneyInput | null;
    differenceVes: MoneyInput | null;
  }[];
}

/**
 * Resumen del día para cerrar el negocio: qué se vendió y por qué medio, qué
 * salió, cuánto se perdió y cómo cuadró la caja. Los dólares y los bolívares
 * de mostrador se muestran por separado: no se mezclan a una tasa.
 */
export function buildDayClose(i: DayCloseInput) {
  const methods = new Map<string, { usd: MoneyInput; count: number }>();
  const add = (method: string, total: MoneyInput, count: number) => {
    const cur = methods.get(method) ?? { usd: 0, count: 0 };
    methods.set(method, {
      usd: sum([cur.usd, total]),
      count: cur.count + count,
    });
  };
  for (const o of i.orders) add(o.method, o.total, o.count);
  const usdCounter = i.counter.filter((c) => c.currency !== 'VES');
  for (const c of usdCounter) add(c.method, c.total, c.count);

  const ves = new Map<string, { total: MoneyInput; count: number }>();
  for (const c of i.counter.filter((c) => c.currency === 'VES')) {
    const cur = ves.get(c.method) ?? { total: 0, count: 0 };
    ves.set(c.method, {
      total: sum([cur.total, c.total]),
      count: cur.count + c.count,
    });
  }

  const salesUsd = sum([...methods.values()].map((m) => m.usd));
  const salesVes = sum([...ves.values()].map((m) => m.total));
  const salesCount =
    [...methods.values()].reduce((n, m) => n + m.count, 0) +
    [...ves.values()].reduce((n, m) => n + m.count, 0);
  const out = sum([i.purchases, i.expenses]);

  return {
    sales: {
      count: salesCount,
      usd: toNumber(salesUsd),
      ves: toNumber(salesVes),
      byMethodUsd: [...methods]
        .map(([method, v]) => ({
          method,
          total: toNumber(v.usd),
          count: v.count,
        }))
        .sort((a, b) => b.total - a.total),
      byMethodVes: [...ves]
        .map(([method, v]) => ({
          method,
          total: toNumber(v.total),
          count: v.count,
        }))
        .sort((a, b) => b.total - a.total),
    },
    purchases: toNumber(i.purchases),
    expenses: toNumber(i.expenses),
    // Lo vendido en dólares menos lo que salió ese día: una referencia del
    // día, no una utilidad (no incluye lo cobrado en Bs ni lo que se debe).
    netUsd: toNumber(sub(salesUsd, out)),
    losses: { costUsd: toNumber(i.lossesCostUsd), count: i.lossesCount },
    // Una caja cerrada sin contar no tiene diferencia que mostrar.
    cash: i.cashSessions
      .filter((s) => s.difference !== null || s.differenceVes !== null)
      .map((s) => ({
        closedAt: s.closedAt,
        difference: s.difference === null ? null : toNumber(s.difference),
        differenceVes:
          s.differenceVes === null ? null : toNumber(s.differenceVes),
      })),
  };
}
