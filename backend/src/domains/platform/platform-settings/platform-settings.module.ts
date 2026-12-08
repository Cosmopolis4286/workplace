import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { PlatformSettingsController } from './platform-settings.controller';
import { PlatformSettingsService } from './platform-settings.service';
import { KycPolicyService } from './kyc-policy.service';
import { PLATFORM_SETTINGS_FACADE } from './platform-settings.facade';
import { KycApprovedGuard } from '../../../common/guards/kyc-approved.guard';

@Global()
@Module({
  imports: [PrismaModule],
  controllers: [PlatformSettingsController],
  providers: [
    PlatformSettingsService,
    { provide: PLATFORM_SETTINGS_FACADE, useExisting: PlatformSettingsService },
    KycPolicyService,
    KycApprovedGuard,
  ],
  exports: [
    PlatformSettingsService,
    PLATFORM_SETTINGS_FACADE,
    KycPolicyService,
    KycApprovedGuard,
  ],
})
export class PlatformSettingsModule {}
