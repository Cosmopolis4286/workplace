import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
import { FavoritesService } from './favorites.service';
import { CatalogService } from './catalog.service';
import { CatalogEscrowDeadlinesScheduler } from './catalog-escrow-deadlines.scheduler';
import { NotificationsModule } from '../../engagement/notifications/notifications.module';
import { PrismaModule } from '../../../prisma/prisma.module';
import { EscrowModule } from '../../money/escrow/escrow.module';
import { PlatformFeesModule } from '../../money/platform-fees/platform-fees.module';
import { UsageCreditsModule } from '../../money/usage-credits/usage-credits.module';
import { FeatureGrantsModule } from '../../money/feature-grants/feature-grants.module';
import { ReviewReminderScheduler } from './review-reminder.scheduler';
import { ReorderReminderScheduler } from './reorder-reminder.scheduler';
import { LoyaltyService } from './loyalty.service';
import { WeeklyDigestScheduler } from './weekly-digest.scheduler';
import { CatalogFreshnessScheduler } from './catalog-freshness.scheduler';
import { SponsoredPlacementsService } from './sponsored-placements.service';
import { StockNoticesService } from './stock-notices.service';
import { WantedService } from './wanted.service';
import { PlatformDeliveryService } from './platform-delivery.service';

import { DeliveryModule } from '../../operations/delivery/delivery.module';

@Module({
  imports: [
    PrismaModule,
    NotificationsModule,
    EscrowModule,
    PlatformFeesModule,
    UsageCreditsModule,
    FeatureGrantsModule,
    DeliveryModule,
  ],
  controllers: [CatalogController],
  providers: [
    CatalogService,
    CatalogEscrowDeadlinesScheduler,
    ReviewReminderScheduler,
    ReorderReminderScheduler,
    LoyaltyService,
    WeeklyDigestScheduler,
    CatalogFreshnessScheduler,
    SponsoredPlacementsService,
    StockNoticesService,
    WantedService,
    PlatformDeliveryService,
    FavoritesService,
  ],
  exports: [CatalogService],
})
export class CatalogModule {}
