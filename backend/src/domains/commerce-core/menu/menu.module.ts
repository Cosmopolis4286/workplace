import { Module } from '@nestjs/common';
import { MenuController } from './menu.controller';
import { MenuService } from './menu.service';
import { StockSnapshotScheduler } from './stock-snapshot.scheduler';
import { OfferExpiryScheduler } from './offer-expiry.scheduler';
import { PrismaModule } from '../../../prisma/prisma.module';
import { NotificationsModule } from '../../engagement/notifications/notifications.module';
import { PlansModule } from '../../money/plans/plans.module';

@Module({
  imports: [PrismaModule, NotificationsModule, PlansModule],
  controllers: [MenuController],
  providers: [MenuService, StockSnapshotScheduler, OfferExpiryScheduler],
  exports: [StockSnapshotScheduler, MenuService],
})
export class MenuModule {}
