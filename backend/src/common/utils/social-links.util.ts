import { BadRequestException } from '@nestjs/common';

/**
 * Redes sociales del perfil público (/loja/:slug). El dueño escribe lo que
 * quiere ("@mitienda", "instagram.com/mitienda", "0414-1234567"); lo que se
 * guarda siempre es una URL https canónica de esa red. Se rechaza cualquier
 * otra cosa: la página pública pinta el valor como `href`, y un
 * `javascript:...` guardado ahí se ejecutaría en el origen de la app al
 * hacer clic (robo de sesión).
 */

type Network = 'instagram' | 'facebook' | 'whatsapp' | 'tiktok';

const HOSTS: Record<Exclude<Network, 'whatsapp'>, RegExp> = {
  instagram: /^(www\.)?instagram\.com$/i,
  facebook: /^((www|m|web)\.)?(facebook\.com|fb\.com)$/i,
  tiktok: /^(www\.)?tiktok\.com$/i,
};

const BASE: Record<Exclude<Network, 'whatsapp'>, string> = {
  instagram: 'https://instagram.com/',
  facebook: 'https://facebook.com/',
  tiktok: 'https://tiktok.com/@',
};

const HANDLE = /^[A-Za-z0-9._-]{1,60}$/;
const LABELS: Record<Network, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  whatsapp: 'WhatsApp',
  tiktok: 'TikTok',
};

export function normalizeSocialLink(
  network: Network,
  raw: string | null | undefined
): string | null {
  const value = (raw ?? '').trim();
  if (!value) return null;
  const invalid = () =>
    new BadRequestException(`El enlace de ${LABELS[network]} no es válido`);

  if (network === 'whatsapp') {
    // Un número (con +, espacios o guiones) o un enlace de wa.me.
    const fromUrl = value.match(
      /^https?:\/\/(?:wa\.me|api\.whatsapp\.com\/send\?phone=)\/?(\d{7,15})/i
    );
    let digits = fromUrl ? fromUrl[1] : value.replace(/[\s\-().+]/g, '');
    // Número local venezolano (0414...) → formato internacional (58414...).
    if (/^0\d{10}$/.test(digits)) digits = `58${digits.slice(1)}`;
    if (!/^\d{7,15}$/.test(digits)) throw invalid();
    return `https://wa.me/${digits}`;
  }

  if (/^https?:\/\//i.test(value) || /\w\.\w+\//.test(value)) {
    let url: URL;
    try {
      url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    } catch {
      throw invalid();
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw invalid();
    if (!HOSTS[network].test(url.hostname)) throw invalid();
    return `https://${url.hostname.replace(/^(www|m|web)\./i, '')}${url.pathname}${url.search}`.slice(
      0,
      200
    );
  }

  const handle = value.replace(/^@/, '');
  if (!HANDLE.test(handle)) throw invalid();
  return `${BASE[network]}${handle}`;
}

export function normalizeSocialLinks(
  links: Partial<Record<Network, string | null>> | null | undefined
): Record<string, string> | undefined {
  if (!links) return undefined;
  const out: Record<string, string> = {};
  for (const network of Object.keys(LABELS) as Network[]) {
    const normalized = normalizeSocialLink(network, links[network]);
    if (normalized) out[network] = normalized;
  }
  return out;
}
