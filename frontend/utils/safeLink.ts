/**
 * Enlace seguro para una red social guardada por el comercio. El valor viene
 * de un campo de texto libre (y datos antiguos pueden ser "@tienda" o hasta
 * "javascript:..."): solo se devuelve una URL http(s) o una que se arma a
 * partir de un usuario/número; todo lo demás es null y no se pinta el enlace.
 */
const BASE: Record<string, string> = {
  instagram: 'https://instagram.com/',
  facebook: 'https://facebook.com/',
  tiktok: 'https://tiktok.com/@',
}

export function safeSocialHref(network: string, raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const value = raw.trim()
  if (!value) return null

  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value)
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
    } catch {
      return null
    }
  }

  if (network === 'whatsapp') {
    let digits = value.replace(/[\s\-().+]/g, '')
    if (/^0\d{10}$/.test(digits)) digits = `58${digits.slice(1)}`
    return /^\d{7,15}$/.test(digits) ? `https://wa.me/${digits}` : null
  }

  const handle = value.replace(/^@/, '')
  return BASE[network] && /^[A-Za-z0-9._-]{1,60}$/.test(handle) ? `${BASE[network]}${handle}` : null
}
