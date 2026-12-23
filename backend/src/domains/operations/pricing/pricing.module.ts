import { Module } from '@nestjs/common';
import { PriceGuardService } from './price-guard.service';
import { PriceGuardController } from './price-guard.controller';
import { PurchasesModule } from '../purchases/purchases.module';
import { MarginAlertScheduler } from './margin-alert.scheduler';
import { NotificationsModule } from '../../engagement/notifications/notifications.module';

@Module({
  imports: [PurchasesModule, NotificationsModule],
  controllers: [PriceGuardController],
  providers: [PriceGuardService, MarginAlertScheduler],
  exports: [PriceGuardService],
})
export class PricingModule {}
