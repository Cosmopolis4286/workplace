import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PreorderLotsService } from './preorder-lots.service';

// Cada hora cierra los lotes cuya fecha de corte pasó: con el mínimo de
// kilos se confirman, sin él se cancelan y se avisa a los compradores.
@Injectable()
export class PreorderLotsScheduler {
  private readonly logger = new Logger(PreorderLotsScheduler.name);

  constructor(private readonly lots: PreorderLotsService) {}

  @Cron(CronExpression.EVERY_HOUR)
  async closeDueLots() {
    try {
      const { confirmed, cancelled } = await this.lots.closeDueLots();
      if (confirmed || cancelled) {
        this.logger.log(
          `Lotes cerrados por fecha de corte: ${confirmed} confirmados, ${cancelled} cancelados`
        );
      }
    } catch (error) {
      this.logger.error('Falló el cierre de lotes por fecha de corte', error);
    }
  }
}
