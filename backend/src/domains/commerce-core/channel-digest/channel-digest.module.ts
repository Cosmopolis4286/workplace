import { Module } from '@nestjs/common';
import { TelegramModule } from '../../engagement/telegram/telegram.module';
import { ChannelDigestScheduler } from './channel-digest.scheduler';
import { ChannelDigestService } from './channel-digest.service';

@Module({
  imports: [TelegramModule],
  providers: [ChannelDigestService, ChannelDigestScheduler],
})
export class ChannelDigestModule {}
