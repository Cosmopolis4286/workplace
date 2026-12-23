import { Module } from '@nestjs/common';
import {
  PreorderLotsController,
  PreorderLotsManageController,
} from './preorder-lots.controller';
import { PreorderLotsService } from './preorder-lots.service';
import { PreorderLotsScheduler } from './preorder-lots.scheduler';
import { PlansModule } from '../../money/plans/plans.module';
import { NotificationsModule } from '../../engagement/notifications/notifications.module';

@Module({
  imports: [PlansModule, NotificationsModule],
  controllers: [PreorderLotsController, PreorderLotsManageController],
  providers: [PreorderLotsService, PreorderLotsScheduler],
})
export class PreorderLotsModule {}
