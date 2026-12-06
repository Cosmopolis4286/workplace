import { Test, TestingModule } from '@nestjs/testing';
import { ExpenseStatus } from '@prisma/client';
import { ExpenseOverdueScheduler } from '../../domains/operations/expenses/expense-overdue.scheduler';
import { NotificationsService } from '../../domains/engagement/notifications/notifications.service';
import { PrismaService } from '../../prisma/prisma.service';

describe('ExpenseOverdueScheduler', () => {
  let scheduler: ExpenseOverdueScheduler;
  let mockPrismaService: any;
  let mockNotifications: any;
  const flush = () => new Promise((r) => setImmediate(r));

  beforeEach(async () => {
    mockPrismaService = {
      expense: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'e1', commerceId: 'c1' },
          { id: 'e2', commerceId: 'c1' },
          { id: 'e3', commerceId: 'c2' },
        ]),
        updateMany: jest.fn().mockResolvedValue({ count: 3 }),
      },
    };
    mockNotifications = {
      notifyExpensesOverdue: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExpenseOverdueScheduler,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: NotificationsService, useValue: mockNotifications },
      ],
    }).compile();

    scheduler = module.get<ExpenseOverdueScheduler>(ExpenseOverdueScheduler);
  });

  describe('markOverdue', () => {
    it('marca OVERDUE solo los gastos PENDING con fecha anterior a la actual', async () => {
      const now = new Date('2026-09-06T00:00:00Z');

      await scheduler.markOverdue(now);

      expect(mockPrismaService.expense.findMany).toHaveBeenCalledWith({
        where: { status: ExpenseStatus.PENDING, date: { lt: now } },
        select: { id: true, commerceId: true },
      });
      expect(mockPrismaService.expense.updateMany).toHaveBeenCalledWith({
        where: {
          id: { in: ['e1', 'e2', 'e3'] },
          status: ExpenseStatus.PENDING,
        },
        data: { status: ExpenseStatus.OVERDUE },
      });
    });

    it('devuelve el conteo de gastos actualizados', async () => {
      const result = await scheduler.markOverdue(new Date());

      expect(result).toEqual({ count: 3 });
    });

    it('avisa una vez por negocio con cuántos gastos vencieron', async () => {
      await scheduler.markOverdue(new Date());
      await flush();

      expect(mockNotifications.notifyExpensesOverdue).toHaveBeenCalledTimes(2);
      expect(mockNotifications.notifyExpensesOverdue).toHaveBeenCalledWith(
        'c1',
        2
      );
      expect(mockNotifications.notifyExpensesOverdue).toHaveBeenCalledWith(
        'c2',
        1
      );
    });

    it('sin gastos vencidos no actualiza ni avisa', async () => {
      mockPrismaService.expense.findMany.mockResolvedValue([]);

      const result = await scheduler.markOverdue(new Date());
      await flush();

      expect(result).toEqual({ count: 0 });
      expect(mockPrismaService.expense.updateMany).not.toHaveBeenCalled();
      expect(mockNotifications.notifyExpensesOverdue).not.toHaveBeenCalled();
    });
  });
});
