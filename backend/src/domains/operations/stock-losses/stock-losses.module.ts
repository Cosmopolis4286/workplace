import { Module } from '@nestjs/common';
import { StockLossesController } from './stock-losses.controller';
import { StockLossesService } from './stock-losses.service';
import { ExpiryScheduler } from './expiry.scheduler';
import { NotificationsModule } from '../../engagement/notifications/notifications.module';
import { PlansModule } from '../../money/plans/plans.module';

@Module({
  imports: [NotificationsModule, PlansModule],
  controllers: [StockLossesController],
  providers: [StockLossesService, ExpiryScheduler],
  exports: [StockLossesService],
})
export class StockLossesModule {}
