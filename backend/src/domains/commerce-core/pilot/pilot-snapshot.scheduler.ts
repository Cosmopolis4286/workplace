import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PilotService } from './pilot.service';

/**
 * Guarda cada domingo la foto del piloto por localidad. El panel solo sabe
 * cuántos comercios actualizaron «hoy»; sin esta foto no hay historial de
 * semana a semana.
 */
@Injectable()
export class PilotSnapshotScheduler {
  private readonly logger = new Logger(PilotSnapshotScheduler.name);

  constructor(private readonly pilot: PilotService) {}

  // Domingo 22:00 UTC (18:00 en Caracas): sigue dentro de la misma semana.
  @Cron('0 22 * * 0')
  async handle() {
    try {
      const n = await this.pilot.saveSnapshots();
      this.logger.log(`Fotos semanales del piloto guardadas: ${n}`);
    } catch (error) {
      this.logger.error('Pilot weekly snapshot failed:', error);
    }
  }
}
