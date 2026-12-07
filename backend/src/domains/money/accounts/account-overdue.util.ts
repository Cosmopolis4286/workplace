import { AccountStatus } from '@prisma/client';
import { caracasYmd } from '../../../common/utils/caracas-date.util';

const OPEN: AccountStatus[] = [AccountStatus.PENDING, AccountStatus.OVERDUE];
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Hoy en Caracas como `Date` a medianoche UTC: es lo que se compara con
 * `dueDate`, que se guarda como fecha (`YYYY-MM-DD` → medianoche UTC). Así una
 * cuenta que vence "hoy" no se marca vencida un día antes por la zona horaria.
 */
export function todayForDueDates(now: Date = new Date()): Date {
  return new Date(`${caracasYmd(now)}T00:00:00Z`);
}

/**
 * Nadie cambia el estado a OVERDUE (no hay proceso que lo haga), así que la
 * "vencida" se deriva: cuenta abierta con fecha de vencimiento anterior a hoy.
 */
export function overdueInfo(
  row: { status: AccountStatus; dueDate: Date | null },
  now: Date = new Date()
): { isOverdue: boolean; daysOverdue: number } {
  if (!OPEN.includes(row.status) || !row.dueDate) {
    return { isOverdue: false, daysOverdue: 0 };
  }
  const today = todayForDueDates(now);
  const due = new Date(`${row.dueDate.toISOString().slice(0, 10)}T00:00:00Z`);
  const days = Math.floor((today.getTime() - due.getTime()) / DAY_MS);
  return days > 0
    ? { isOverdue: true, daysOverdue: days }
    : { isOverdue: false, daysOverdue: 0 };
}

export const OPEN_ACCOUNT_STATUSES = OPEN;
