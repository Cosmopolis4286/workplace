import { DeliveryStatus } from '@prisma/client';

const MINUTE = 60_000;

/** Sin repartidor pasado este rato, se avisa al comercio. */
export const UNASSIGNED_AFTER_MIN = 15;
/** Tiempo previsto si el comercio no puso uno. */
export const DEFAULT_ETA_MIN = 45;
/** Margen sobre el tiempo previsto antes de dar la entrega por demorada. */
export const LATE_GRACE_MIN = 15;
/** Una entrega abierta hace más que esto es un dato olvidado, no una demora: no se avisa. */
export const STALE_AFTER_HOURS = 12;

export type LateKind = 'UNASSIGNED' | 'LATE';

export interface LateCandidate {
  status: DeliveryStatus;
  createdAt: Date;
  estimatedTime: number | null;
  driverId: string | null;
  unassignedAlertSentAt: Date | null;
  lateAlertSentAt: Date | null;
}

const IN_PROGRESS: DeliveryStatus[] = [
  DeliveryStatus.ASSIGNED,
  DeliveryStatus.PICKING_UP,
  DeliveryStatus.IN_TRANSIT,
];

/** Minutos desde que se creó la entrega. */
export function elapsedMinutes(createdAt: Date, now: Date): number {
  return Math.floor((now.getTime() - createdAt.getTime()) / MINUTE);
}

/**
 * ¿Hay que avisar de esta entrega? «UNASSIGNED»: sigue pendiente y nadie la
 * tomó. «LATE»: ya tiene repartidor pero pasó su tiempo previsto más el margen.
 * Cada aviso se manda una sola vez por entrega.
 */
export function lateKind(d: LateCandidate, now: Date): LateKind | null {
  const elapsed = elapsedMinutes(d.createdAt, now);
  if (elapsed > STALE_AFTER_HOURS * 60) return null;

  if (d.status === DeliveryStatus.PENDING && !d.driverId) {
    return !d.unassignedAlertSentAt && elapsed >= UNASSIGNED_AFTER_MIN
      ? 'UNASSIGNED'
      : null;
  }
  if (IN_PROGRESS.includes(d.status)) {
    const limit = (d.estimatedTime ?? DEFAULT_ETA_MIN) + LATE_GRACE_MIN;
    return !d.lateAlertSentAt && elapsed > limit ? 'LATE' : null;
  }
  return null;
}
