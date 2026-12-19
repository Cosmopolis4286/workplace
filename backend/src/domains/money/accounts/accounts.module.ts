import { Module } from '@nestjs/common';
import { AccountReceivablesService } from './account-receivables.service';
import { AccountReceivablesController } from './account-receivables.controller';
import { AccountPayablesService } from './account-payables.service';
import { AccountPayablesController } from './account-payables.controller';
import { ExchangeRatesModule } from '../exchange-rates/exchange-rates.module';
import { PlansModule } from '../plans/plans.module';
import { NotificationsModule } from '../../engagement/notifications/notifications.module';
import { ReceivablesOverdueScheduler } from './receivables-overdue.scheduler';

@Module({
  imports: [ExchangeRatesModule, PlansModule, NotificationsModule],
  controllers: [AccountReceivablesController, AccountPayablesController],
  providers: [
    AccountReceivablesService,
    AccountPayablesService,
    ReceivablesOverdueScheduler,
  ],
  exports: [AccountReceivablesService, AccountPayablesService],
})
export class AccountsModule {}
