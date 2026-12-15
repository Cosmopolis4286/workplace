import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { NotificationsModule } from '../../engagement/notifications/notifications.module';
import { MessangiSmsProvider } from '../../identity-access/auth/messangi-sms.provider';
import { PromotersController } from './promoters.controller';
import { PromotersService } from './promoters.service';

@Module({
  imports: [PrismaModule, NotificationsModule],
  controllers: [PromotersController],
  providers: [PromotersService, MessangiSmsProvider],
  exports: [PromotersService],
})
export class PromotersModule {}
