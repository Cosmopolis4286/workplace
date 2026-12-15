import { Module, Global } from '@nestjs/common';
import { AuditService } from './audit.service';
import { AuditController } from './audit.controller';
import { AUDIT_FACADE } from './audit.facade';

@Global()
@Module({
  providers: [
    AuditService,
    { provide: 'AUDIT_SERVICE', useExisting: AuditService },
    { provide: AUDIT_FACADE, useExisting: AuditService },
  ],
  controllers: [AuditController],
  exports: [AuditService, 'AUDIT_SERVICE', AUDIT_FACADE],
})
export class AuditModule {}
