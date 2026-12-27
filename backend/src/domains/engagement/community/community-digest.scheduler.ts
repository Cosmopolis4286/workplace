import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CommunityDigestService } from './community-digest.service';

// Domingos 12:00 UTC = 8:00 en Caracas. La segunda pasada (14:00 UTC) solo
// actúa si la primera falló: el candado evita publicarlo dos veces.
@Injectable()
export class CommunityDigestScheduler {
  private readonly logger = new Logger(CommunityDigestScheduler.name);

  constructor(private readonly digest: CommunityDigestService) {}

  @Cron('0 12,14 * * 0')
  async publish() {
    try {
      const result = await this.digest.publishWeekly();
      if (result === 'sent')
        this.logger.log('Resumen semanal de Nexo publicado en el canal');
    } catch (error) {
      this.logger.error('Falló el resumen semanal de Nexo', error);
    }
  }
}
