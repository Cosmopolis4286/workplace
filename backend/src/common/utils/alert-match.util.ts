// Alertas guardadas («avísame cuando haya X»): texto de la alerta y coincidencia
// con un contenido nuevo. Compartido por empleos y Nexo; puro, sin base de datos.
import { foldText } from './search-tokens.util';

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

/** Todas las palabras de la alerta aparecen en alguno de los textos (sin tildes ni mayúsculas). */
export function textMatchesAlert(
  parts: (string | null | undefined)[],
  query: string
): boolean {
  const tokens = alertTokens(query);
  if (!tokens.length) return false;
  const haystack = foldText(parts.filter(Boolean).join(' '));
  return tokens.every((t) => haystack.includes(t));
}
