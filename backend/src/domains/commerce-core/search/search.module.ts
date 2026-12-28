import { Module } from '@nestjs/common';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';
import { CatalogModule } from '../catalog/catalog.module';
import { ServicesModule } from '../services/services.module';
import { JobsModule } from '../../platform/jobs/jobs.module';
import { MatchingModule } from '../matching/matching.module';
import { TelegramModule } from '../../engagement/telegram/telegram.module';
import { TelegramSearchBot } from './telegram-search.bot';
import { TelegramOrderFlow } from './telegram-order.flow';
import { TelegramServiceFlow } from './telegram-service.flow';

@Module({
  imports: [
    CatalogModule,
    ServicesModule,
    JobsModule,
    MatchingModule,
    TelegramModule,
  ],
  controllers: [SearchController],
  providers: [
    SearchService,
    TelegramSearchBot,
    TelegramOrderFlow,
    TelegramServiceFlow,
  ],
})
export class SearchModule {}
