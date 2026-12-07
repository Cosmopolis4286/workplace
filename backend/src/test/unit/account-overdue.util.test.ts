import { AccountStatus } from '@prisma/client';
import {
  overdueInfo,
  todayForDueDates,
} from '../../domains/money/accounts/account-overdue.util';

describe('overdueInfo', () => {
  // 10 dic 2026, 22:00 en Caracas = 11 dic 02:00 UTC
  const now = new Date('2026-12-11T02:00:00Z');

  it('hoy en Caracas, no el día UTC', () => {
    expect(todayForDueDates(now).toISOString()).toBe(
      '2026-12-10T00:00:00.000Z'
    );
  });

  it('una cuenta que vence hoy no está vencida', () => {
    expect(
      overdueInfo(
        { status: AccountStatus.PENDING, dueDate: new Date('2026-12-10') },
        now
      )
    ).toEqual({ isOverdue: false, daysOverdue: 0 });
  });

  it('vence ayer: vencida hace 1 día', () => {
    expect(
      overdueInfo(
        { status: AccountStatus.PENDING, dueDate: new Date('2026-12-09') },
        now
      )
    ).toEqual({ isOverdue: true, daysOverdue: 1 });
  });

  it('pagada, cancelada o sin fecha nunca está vencida', () => {
    for (const row of [
      { status: AccountStatus.PAID, dueDate: new Date('2020-01-01') },
      { status: AccountStatus.CANCELLED, dueDate: new Date('2020-01-01') },
      { status: AccountStatus.PENDING, dueDate: null },
    ]) {
      expect(overdueInfo(row, now).isOverdue).toBe(false);
    }
  });
});
