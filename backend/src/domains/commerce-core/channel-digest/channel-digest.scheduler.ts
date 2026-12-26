import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ChannelDigestService } from './channel-digest.service';

// 12:00 UTC = 8:00 en Caracas. La segunda pasada (14:00 UTC) solo actúa si la
// primera falló: el candado diario evita publicar dos veces.
@Injectable()
export class ChannelDigestScheduler {
  private readonly logger = new Logger(ChannelDigestScheduler.name);

  constructor(private readonly digest: ChannelDigestService) {}

  @Cron('0 12,14 * * *')
  async publish() {
    try {
      const result = await this.digest.publishDaily();
      if (result === 'sent')
        this.logger.log('Resumen diario publicado en el canal');
    } catch (error) {
      this.logger.error('Falló el resumen diario del canal', error);
    }
  }
}
