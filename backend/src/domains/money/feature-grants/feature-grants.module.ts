import { Module } from '@nestjs/common';
import { FeatureGrantsService } from './feature-grants.service';
import { FeatureGrantsController } from './feature-grants.controller';
import { FeatureGrantsScheduler } from './feature-grants.scheduler';
import { FEATURE_GRANTS_FACADE } from './feature-grants.facade';

@Module({
  controllers: [FeatureGrantsController],
  providers: [
    FeatureGrantsService,
    FeatureGrantsScheduler,
    { provide: FEATURE_GRANTS_FACADE, useExisting: FeatureGrantsService },
  ],
  exports: [FeatureGrantsService, FEATURE_GRANTS_FACADE],
})
export class FeatureGrantsModule {}
