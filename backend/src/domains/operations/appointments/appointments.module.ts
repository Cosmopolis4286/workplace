import { Module } from '@nestjs/common';
import { AppointmentsService } from './appointments.service';
import { AppointmentsController } from './appointments.controller';
import { NotificationsModule } from '../../engagement/notifications/notifications.module';
import { AppointmentReminderScheduler } from './appointment-reminder.scheduler';
import { PlansModule } from '../../money/plans/plans.module';

@Module({
  imports: [PlansModule, NotificationsModule],
  controllers: [AppointmentsController],
  providers: [AppointmentsService, AppointmentReminderScheduler],
})
export class AppointmentsModule {}
