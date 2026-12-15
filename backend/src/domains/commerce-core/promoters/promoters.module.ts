import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { NotificationsModule } from '../../engagement/notifications/notifications.module';
import { MessangiSmsProvider } from '../../identity-access/auth/messangi-sms.provider';
import { MenuModule } from '../menu/menu.module';
import { PromoterCatalogController } from './promoter-catalog.controller';
import { PromoterCatalogService } from './promoter-catalog.service';
import { PromotersController } from './promoters.controller';
import { PromotersService } from './promoters.service';

@Module({
  imports: [PrismaModule, NotificationsModule, MenuModule],
  controllers: [PromotersController, PromoterCatalogController],
  providers: [PromotersService, PromoterCatalogService, MessangiSmsProvider],
  exports: [PromotersService],
})
export class PromotersModule {}
