import { Module } from '@nestjs/common';
import {
  CommunityController,
  CommunityModerationController,
  PublicCommunityController,
} from './community.controller';
import { CommunityService } from './community.service';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [NotificationsModule],
  controllers: [
    PublicCommunityController,
    CommunityController,
    CommunityModerationController,
  ],
  providers: [CommunityService],
})
export class CommunityModule {}
