import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AppointmentStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationsService } from '../../engagement/notifications/notifications.service';

const MINUTE_MS = 60 * 1000;
// El cron corre cada 15 min y la ventana mide lo mismo: cada reserva cae en
// una sola ejecución, así que se avisa una única vez, ~1 hora antes.
const WINDOW_MINUTES = 15;
const LEAD_MINUTES = 60;

@Injectable()
export class AppointmentReminderScheduler {
  private readonly logger = new Logger(AppointmentReminderScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService
  ) {}

  @Cron('0 */15 * * * *', { name: 'appointment-reminders' })
  async handleReminders() {
    try {
      const n = await this.remindUpcoming();
      if (n > 0) this.logger.log(`Recordatorios de reservas enviados: ${n}`);
    } catch (error) {
      this.logger.error('Recordatorio de reservas falló:', error);
    }
  }

  async remindUpcoming(now = new Date()) {
    const upper = new Date(now.getTime() + LEAD_MINUTES * MINUTE_MS);
    const lower = new Date(upper.getTime() - WINDOW_MINUTES * MINUTE_MS);
    const upcoming = await this.prisma.appointment.findMany({
      where: {
        status: {
          in: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED],
        },
        date: { gt: lower, lte: upper },
      },
      select: {
        commerceId: true,
        customerName: true,
        date: true,
        partySize: true,
      },
    });
    for (const a of upcoming) {
      Promise.resolve()
        .then(() =>
          this.notifications.notifyAppointmentSoon(
            a.commerceId,
            a.customerName,
            a.date,
            a.partySize
          )
        )
        .catch(() => undefined);
    }
    return upcoming.length;
  }
}
