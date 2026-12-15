import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { NotificationsModule } from '../../engagement/notifications/notifications.module';
import { MessangiSmsProvider } from '../../identity-access/auth/messangi-sms.provider';
import { MenuModule } from '../menu/menu.module';
import { PromoterActivityService } from './promoter-activity.service';
import { PromoterClaimController } from './promoter-claim.controller';
import { PromoterClaimService } from './promoter-claim.service';
import { PromoterCatalogController } from './promoter-catalog.controller';
import { PromoterCatalogService } from './promoter-catalog.service';
import { PromotersController } from './promoters.controller';
import { PromotersService } from './promoters.service';

@Module({
  imports: [PrismaModule, NotificationsModule, MenuModule],
  controllers: [
    PromotersController,
    PromoterCatalogController,
    PromoterClaimController,
  ],
  providers: [
    PromotersService,
    PromoterCatalogService,
    PromoterActivityService,
    PromoterClaimService,
    MessangiSmsProvider,
  ],
  exports: [PromotersService],
})
export class PromotersModule {}
