import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { PlatformSettingsController } from './platform-settings.controller';
import { PlatformSettingsService } from './platform-settings.service';
import { KycPolicyService } from './kyc-policy.service';
import { PLATFORM_SETTINGS_FACADE } from './platform-settings.facade';
import { KYC_POLICY_FACADE } from './kyc-policy.facade';
import { KycApprovedGuard } from '../../../common/guards/kyc-approved.guard';

@Global()
@Module({
  imports: [PrismaModule],
  controllers: [PlatformSettingsController],
  providers: [
    PlatformSettingsService,
    { provide: PLATFORM_SETTINGS_FACADE, useExisting: PlatformSettingsService },
    KycPolicyService,
    { provide: KYC_POLICY_FACADE, useExisting: KycPolicyService },
    KycApprovedGuard,
  ],
  exports: [
    PlatformSettingsService,
    PLATFORM_SETTINGS_FACADE,
    KycPolicyService,
    KYC_POLICY_FACADE,
    KycApprovedGuard,
  ],
})
export class PlatformSettingsModule {}
