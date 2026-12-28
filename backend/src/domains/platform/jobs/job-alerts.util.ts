// Alertas de empleo: qué empleos cumplen una búsqueda guardada. Aparte del
// servicio para poder probarlo sin base de datos.
import { foldText } from '../../../common/utils/search-tokens.util';

export const JOB_ALERTS_PER_USER = 5;
export const JOB_ALERT_MIN_LENGTH = 3;
export const JOB_ALERT_MAX_LENGTH = 80;
/** Cuántas personas se avisan como máximo por cada empleo publicado. */
export const JOB_ALERT_MAX_NOTIFIED = 100;

const MIN_TOKEN = 3;

/** Texto de la alerta como se guarda: espacios limpios y en minúsculas. */
export function normalizeAlertQuery(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Palabras de la alerta (sin tildes, ≥3 letras, sin repetir). */
export function alertTokens(query: string): string[] {
  return [
    ...new Set(
      foldText(query)
        .split(/[^a-z0-9ñ]+/)
        .filter((w) => w.length >= MIN_TOKEN)
    ),
  ];
}

export interface AlertableJob {
  title: string;
  description: string;
  tags: string[];
  location: string | null;
}

/** El empleo cumple la alerta si TODAS sus palabras aparecen en el título, la descripción, las etiquetas o el lugar. */
export function jobMatchesAlert(job: AlertableJob, query: string): boolean {
  const tokens = alertTokens(query);
  if (!tokens.length) return false;
  const haystack = foldText(
    [job.title, job.description, job.tags.join(' '), job.location ?? ''].join(
      ' '
    )
  );
  return tokens.every((t) => haystack.includes(t));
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
