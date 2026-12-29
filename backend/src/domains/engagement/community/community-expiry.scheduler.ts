import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CommunityExpiryService } from './community-expiry.service';

// Todos los días 13:00 UTC = 9:00 en Caracas.
@Injectable()
export class CommunityExpiryScheduler {
  private readonly logger = new Logger(CommunityExpiryScheduler.name);

  constructor(private readonly expiry: CommunityExpiryService) {}

  @Cron('0 13 * * *')
  async run() {
    try {
      const sent = await this.expiry.remindExpiring();
      if (sent)
        this.logger.log(`Recordatorios de vencimiento de Nexo: ${sent}`);
    } catch (error) {
      this.logger.error('Falló el recordatorio de vencimiento de Nexo', error);
    }
    try {
      const nudged = await this.expiry.nudgeSeeking();
      if (nudged) this.logger.log(`Pedidos «Se busca» avisados: ${nudged}`);
    } catch (error) {
      this.logger.error('Falló el aviso de «Se busca» de Nexo', error);
    }
  }
}
