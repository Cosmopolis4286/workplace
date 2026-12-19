/** Palabras que no sirven para encontrar comercios (artículos, preposiciones…). */
const STOP = new Set([
  'para',
  'con',
  'sin',
  'una',
  'uno',
  'unos',
  'unas',
  'del',
  'los',
  'las',
  'que',
  'por',
  'busco',
  'necesito',
  'quiero',
  'alguien',
  'donde',
  'hay',
  'esta',
  'este',
  'como',
  'muy',
  'mas',
  'más',
]);

/** Hasta 4 palabras útiles (≥4 letras) del texto, para buscar productos parecidos. */
export function wantedKeywords(text: string): string[] {
  const words = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9ñ]+/)
    .filter((w) => w.length >= 4 && !STOP.has(w));
  return [...new Set(words)].slice(0, 4);
}
