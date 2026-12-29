import {
  CONTACT_INFO_NOT_ALLOWED_MESSAGE,
  detectContactInfo,
} from './contact-redaction.util';

/** Minúsculas, sin tildes y con espacios simples, para comparar texto. */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Temas que no son de la red: política y religión. La lista es corta a
// propósito (palabras que casi solo aparecen en esos temas): una coincidencia
// NO borra la publicación, la deja en revisión hasta que alguien la apruebe.
export const POLITICS = [
  'maduro',
  'chavez',
  'chavismo',
  'chavista',
  'psuv',
  'oposicion',
  'opositor',
  'elecciones',
  'candidato',
  'candidata',
  'dictadura',
  'dictador',
  'revolucion',
  'socialismo',
  'comunismo',
  'fascista',
  'guaido',
  'machado',
  'capriles',
  'diosdado',
  'cne',
  'partido politico',
  'votar por',
  'voto por',
];
export const RELIGION = [
  'biblia',
  'iglesia',
  'pastor',
  'pastores',
  'evangelio',
  'evangelico',
  'evangelica',
  'catolico',
  'catolica',
  'sermon',
  'oracion',
  'orar',
  'profeta',
  'culto',
  'misa',
  'santeria',
  'brujeria',
  'jehova',
  'cristianismo',
  'ateo',
  'ateos',
  'islam',
  'rosario',
];

export function containsAny(haystack: string, terms: string[]): string | null {
  const padded = ` ${haystack} `;
  for (const t of terms) if (padded.includes(` ${t} `)) return t;
  return null;
}

// Groserías, insultos y contenido sexual explícito de uso común. Lista corta a
// propósito: palabras que casi nunca tienen un uso inocente (por eso no entran
// «cono», «perra» ni «sexo», que sí lo tienen). Se compara sobre texto
// normalizado y con letras repetidas colapsadas («puuuta» → «puta»).
const collapse = (t: string) => t.replace(/(.)\1+/g, '$1');
const PROFANITY = [
  'mierda',
  'carajo',
  'verga',
  'pinga',
  'puta',
  'putas',
  'puto',
  'putos',
  'putita',
  'marico',
  'maricos',
  'marica',
  'maricon',
  'mamaguevo',
  'mamahuevo',
  'guevon',
  'huevon',
  'gilipollas',
  'pendejo',
  'pendeja',
  'pendejos',
  'joder',
  'jodido',
  'cabron',
  'cabrona',
  'hijueputa',
  'hijoeputa',
  'hijodeputa',
  'hdp',
  'malparido',
  'malparida',
  'gonorrea',
  'zorra',
  'culo',
  'cojones',
  'follar',
  'chupapollas',
  'idiota',
  'imbecil',
  'estupido',
  'estupida',
  'porno',
  'pornografia',
].map(collapse);

/** Palabra malsonante que contiene el texto, o null. */
export function profanityIn(text: string): string | null {
  const norm = normalizeText(text);
  // «xxx» va aparte: al colapsar letras repetidas quedaría «x» y marcaría «2 x 1».
  if (/(^| )x{3,}( |$)/.test(norm)) return 'xxx';
  return containsAny(collapse(norm), PROFANITY);
}

/** Motivo de política o religión (o null). */
export function politicsOrReligionIn(text: string): string | null {
  const norm = normalizeText(text);
  if (containsAny(norm, POLITICS)) return 'posible tema político';
  if (containsAny(norm, RELIGION)) return 'posible tema religioso';
  return null;
}

/**
 * Para textos que se difunden a otros (p. ej. «Se busca»): devuelve el mensaje
 * que se le muestra a quien lo escribió si no se puede publicar, o null si está
 * bien. Rechaza groserías, política, religión, enlaces y datos de contacto.
 * `topicMessage` adapta el aviso de política/religión al lugar donde se escribe.
 */
export function publicTextProblem(
  text: string,
  topicMessage = 'Aquí solo se publican necesidades de productos o servicios: evita temas políticos o religiosos.'
): string | null {
  if (profanityIn(text)) {
    return 'Tu texto tiene palabras que no se permiten en WorkPlace. Reescríbelo de forma respetuosa.';
  }
  if (politicsOrReligionIn(text)) {
    return topicMessage;
  }
  if (/https?:\/\/|www\./i.test(text) || detectContactInfo(text).length) {
    return CONTACT_INFO_NOT_ALLOWED_MESSAGE;
  }
  return null;
}
