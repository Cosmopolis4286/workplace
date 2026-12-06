import { Module } from '@nestjs/common';
import { KycController } from './kyc.controller';
import { KycService } from './kyc.service';
import { NotificationsModule } from '../../engagement/notifications/notifications.module';
import { MailModule } from '../../engagement/mail/mail.module';

@Module({
  imports: [MailModule, NotificationsModule],
  controllers: [KycController],
  providers: [KycService],
  exports: [KycService],
})
export class KycModule {}
