import { Module } from '@nestjs/common';
import {
  CommunityController,
  CommunityModerationController,
  PublicCommunityController,
} from './community.controller';
import { CommunityService } from './community.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { TelegramModule } from '../telegram/telegram.module';
import { CommunityDigestService } from './community-digest.service';
import { CommunityDigestScheduler } from './community-digest.scheduler';
import { CommunityAlertsService } from './community-alerts.service';
import { CommunityExpiryService } from './community-expiry.service';
import { CommunityExpiryScheduler } from './community-expiry.scheduler';

@Module({
  imports: [NotificationsModule, TelegramModule],
  controllers: [
    PublicCommunityController,
    CommunityController,
    CommunityModerationController,
  ],
  providers: [
    CommunityService,
    CommunityDigestService,
    CommunityDigestScheduler,
    CommunityAlertsService,
    CommunityExpiryService,
    CommunityExpiryScheduler,
  ],
})
export class CommunityModule {}
