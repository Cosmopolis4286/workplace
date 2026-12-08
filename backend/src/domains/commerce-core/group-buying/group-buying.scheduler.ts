import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { GroupBuyingService } from './group-buying.service';

// Cancela campañas OPEN abandonadas (plazo vencido hace más de 7 días sin
// que el organizador las cerrara ni cancelara) y avisa a sus participantes.
@Injectable()
export class GroupBuyingScheduler {
  private readonly logger = new Logger(GroupBuyingScheduler.name);

  constructor(private readonly groupBuying: GroupBuyingService) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async handleStaleCampaigns() {
    try {
      const { cancelled } = await this.groupBuying.cancelStale();
      if (cancelled > 0) {
        this.logger.log(`Campañas abandonadas canceladas: ${cancelled}`);
      }
    } catch (error) {
      this.logger.error('Falló la cancelación de campañas abandonadas', error);
    }
  }
}
