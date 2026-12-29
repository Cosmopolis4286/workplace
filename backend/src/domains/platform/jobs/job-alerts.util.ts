// Alertas de empleo: qué empleos cumplen una búsqueda guardada. Aparte del
// servicio para poder probarlo sin base de datos.
import {
  alertTokens,
  normalizeAlertQuery,
  textMatchesAlert,
} from '../../../common/utils/alert-match.util';

export { alertTokens, normalizeAlertQuery };

export const JOB_ALERTS_PER_USER = 5;
export const JOB_ALERT_MIN_LENGTH = 3;
export const JOB_ALERT_MAX_LENGTH = 80;
/** Cuántas personas se avisan como máximo por cada empleo publicado. */
export const JOB_ALERT_MAX_NOTIFIED = 100;

export interface AlertableJob {
  title: string;
  description: string;
  tags: string[];
  location: string | null;
}

/** El empleo cumple la alerta si TODAS sus palabras aparecen en el título, la descripción, las etiquetas o el lugar. */
export function jobMatchesAlert(job: AlertableJob, query: string): boolean {
  return textMatchesAlert(
    [job.title, job.description, job.tags.join(' '), job.location],
    query
  );
}

/** Una persona recibe un solo aviso por empleo aunque varias de sus alertas coincidan; el tope evita avisar a miles. */
export function usersToNotify(
  alerts: { id: string; userId: string; query: string }[],
  job: AlertableJob,
  limit = JOB_ALERT_MAX_NOTIFIED
): { userId: string; alertId: string; query: string }[] {
  const out = new Map<
    string,
    { userId: string; alertId: string; query: string }
  >();
  for (const a of alerts) {
    if (out.has(a.userId)) continue;
    if (!jobMatchesAlert(job, a.query)) continue;
    out.set(a.userId, { userId: a.userId, alertId: a.id, query: a.query });
    if (out.size >= limit) break;
  }
  return [...out.values()];
}
