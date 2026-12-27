import { Module } from '@nestjs/common';
import { AccountReceivablesService } from './account-receivables.service';
import { AccountReceivablesController } from './account-receivables.controller';
import { AccountPayablesService } from './account-payables.service';
import { AccountPayablesController } from './account-payables.controller';
import { ExchangeRatesModule } from '../exchange-rates/exchange-rates.module';
import { PlansModule } from '../plans/plans.module';
import { NotificationsModule } from '../../engagement/notifications/notifications.module';
import { ReceivablesOverdueScheduler } from './receivables-overdue.scheduler';
import { DebtReminderScheduler } from './debt-reminder.scheduler';
import { MyLedgerService } from './my-ledger.service';
import { MyLedgerController } from './my-ledger.controller';

@Module({
  imports: [ExchangeRatesModule, PlansModule, NotificationsModule],
  controllers: [
    AccountReceivablesController,
    AccountPayablesController,
    MyLedgerController,
  ],
  providers: [
    AccountReceivablesService,
    AccountPayablesService,
    ReceivablesOverdueScheduler,
    DebtReminderScheduler,
    MyLedgerService,
  ],
  exports: [AccountReceivablesService, AccountPayablesService],
})
export class AccountsModule {}
