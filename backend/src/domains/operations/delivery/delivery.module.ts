import { Module } from '@nestjs/common';
import { DriverDeliveriesController } from './driver-deliveries.controller';
import { DeliveryController } from './delivery.controller';
import { DriverInvitationsController } from './driver-invitations.controller';
import { DELIVERY_FACADE } from './delivery.facade';
import { DeliveryService } from './delivery.service';
import { DriverSettlementsService } from './driver-settlements.service';
import { DeliveryFeedbackService } from './delivery-feedback.service';
import { CustomerDeliveriesController } from './customer-deliveries.controller';
import { DriverGraceReminderScheduler } from './driver-grace-reminder.scheduler';
import { LateDeliveryScheduler } from './late-delivery.scheduler';
import { PrismaModule } from '../../../prisma/prisma.module';
import { NotificationsModule } from '../../engagement/notifications/notifications.module';
import { TelegramModule } from '../../engagement/telegram/telegram.module';
import { MailModule } from '../../engagement/mail/mail.module';
import { ReputationModule } from '../../reputation/reputation.module';
import { TrackingModule } from './tracking/tracking.module';
import { PlansModule } from '../../money/plans/plans.module';

@Module({
  imports: [
    PrismaModule,
    NotificationsModule,
    TelegramModule,
    MailModule,
    ReputationModule,
    TrackingModule,
    PlansModule,
  ],
  controllers: [
    DeliveryController,
    DriverInvitationsController,
    DriverDeliveriesController,
    CustomerDeliveriesController,
  ],
  providers: [
    DeliveryService,
    { provide: DELIVERY_FACADE, useExisting: DeliveryService },
    DeliveryFeedbackService,
    DriverSettlementsService,
    DriverGraceReminderScheduler,
    LateDeliveryScheduler,
  ],
  exports: [DELIVERY_FACADE],
})
export class DeliveryModule {}
