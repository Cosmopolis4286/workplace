import { Module } from '@nestjs/common';
import { QuotesController, PublicQuotesController } from './quotes.controller';
import { QuotesService } from './quotes.service';
import { NotificationsModule } from '../../engagement/notifications/notifications.module';

@Module({
  imports: [NotificationsModule],
  controllers: [QuotesController, PublicQuotesController],
  providers: [QuotesService],
})
export class QuotesModule {}
