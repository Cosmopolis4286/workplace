// Demanda por texto libre (búsquedas sin resultado y «Se busca»): se agrupa lo
// que es igual salvo mayúsculas, tildes o espacios, y se cuenta. Nunca lleva
// quién lo escribió: a quien ofrece le sirve el volumen, no la persona.

export interface DemandTerm {
  query: string;
  count: number;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export function groupDemandTerms(texts: string[], limit = 10): DemandTerm[] {
  const groups = new Map<string, { query: string; count: number }>();
  for (const raw of texts) {
    const key = norm(raw);
    if (!key) continue;
    const found = groups.get(key);
    if (found) found.count += 1;
    // Se muestra la primera forma vista, con espacios limpios y en minúsculas.
    else
      groups.set(key, {
        query: raw.replace(/\s+/g, ' ').trim().toLowerCase(),
        count: 1,
      });
  }
  return [...groups.values()]
    .sort((a, b) => b.count - a.count || a.query.localeCompare(b.query))
    .slice(0, Math.max(1, limit));
}
