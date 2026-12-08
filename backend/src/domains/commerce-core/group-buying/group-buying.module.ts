import { Module } from '@nestjs/common';
import { GroupBuyingService } from './group-buying.service';
import { GroupBuyingAccessService } from './group-buying-access.service';
import { GroupBuyingAccessGuard } from './group-buying-access.guard';
import { GroupBuyingScheduler } from './group-buying.scheduler';
import { GroupBuyingController } from './group-buying.controller';
import { GroupBuyingAdminController } from './group-buying-admin.controller';
import { PlatformFeesModule } from '../../money/platform-fees/platform-fees.module';
import { NotificationsModule } from '../../engagement/notifications/notifications.module';
import { PlansModule } from '../../money/plans/plans.module';

@Module({
  imports: [PlatformFeesModule, PlansModule, NotificationsModule],
  controllers: [GroupBuyingController, GroupBuyingAdminController],
  providers: [
    GroupBuyingService,
    GroupBuyingAccessService,
    GroupBuyingAccessGuard,
    GroupBuyingScheduler,
  ],
  exports: [GroupBuyingService, GroupBuyingAccessService],
})
export class GroupBuyingModule {}
