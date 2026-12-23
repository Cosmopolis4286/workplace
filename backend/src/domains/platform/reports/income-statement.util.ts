import { BadRequestException } from '@nestjs/common';
import {
  div,
  sub,
  sum,
  toNumber,
  type MoneyInput,
} from '../../../common/money/money';
import { caracasDayStartOf } from '../../../common/utils/caracas-date.util';

/** «2026-12» → [inicio, fin) del mes en hora de Caracas. */
export function monthRange(month: string): { from: Date; to: Date } {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) throw new BadRequestException('Mes inválido (usa AAAA-MM)');
  const year = Number(m[1]);
  const mon = Number(m[2]);
  const nextYear = mon === 12 ? year + 1 : year;
  const nextMon = mon === 12 ? 1 : mon + 1;
  const from = caracasDayStartOf(`${m[1]}-${m[2]}-01`);
  const to = caracasDayStartOf(
    `${nextYear}-${String(nextMon).padStart(2, '0')}-01`
  );
  if (!from || !to) throw new BadRequestException('Mes inválido');
  return { from, to };
}

export interface StatementInput {
  orders: MoneyInput;
  counterSalesUsd: MoneyInput;
  counterSalesVes: MoneyInput;
  /** Bs por 1 USD vigentes; null si no hay tasa. */
  vesPerUsd: MoneyInput | null;
  services: MoneyInput;
  purchases: MoneyInput;
  expensesByCategory: { name: string; total: MoneyInput }[];
}

/**
 * Estado de ingresos y gastos del mes. Es flujo, no contabilidad: ingresos del
 * mes − compras de mercancía − gastos. Los Bs de mostrador se convierten a la
 * tasa de hoy (no se guarda la tasa de cada venta): se informa aparte para que
 * quien lea el resumen sepa que es aproximado.
 */
export function buildStatement(i: StatementInput) {
  const hasRate = i.vesPerUsd !== null && Number(i.vesPerUsd) > 0;
  const vesInUsd = hasRate
    ? div(i.counterSalesVes, i.vesPerUsd as MoneyInput)
    : 0;
  const income = sum([
    i.orders,
    i.counterSalesUsd,
    i.services,
    // Sin tasa no se inventa la conversión: los Bs quedan fuera del total.
    vesInUsd,
  ]);
  const expenses = sum(i.expensesByCategory.map((c) => c.total));
  const costs = sum([i.purchases, expenses]);
  const net = sub(income, costs);
  const incomeN = toNumber(income);
  return {
    income: {
      orders: toNumber(i.orders),
      counterSalesUsd: toNumber(i.counterSalesUsd),
      counterSalesVes: toNumber(i.counterSalesVes),
      counterSalesVesInUsd: toNumber(vesInUsd),
      vesConverted: hasRate,
      services: toNumber(i.services),
      total: incomeN,
    },
    purchases: toNumber(i.purchases),
    expenses: {
      total: toNumber(expenses),
      byCategory: i.expensesByCategory
        .map((c) => ({ name: c.name, total: toNumber(c.total) }))
        .filter((c) => c.total > 0)
        .sort((a, b) => b.total - a.total),
    },
    net: toNumber(net),
    // Sobre los ingresos; null sin ingresos (dividir por 0 no dice nada).
    marginPct:
      incomeN > 0 ? Math.round((toNumber(net) / incomeN) * 1000) / 10 : null,
  };
}
