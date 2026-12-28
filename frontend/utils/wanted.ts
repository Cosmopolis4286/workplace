export interface WantedResponseRow {
  id: string
  message: string | null
  createdAt: string
  /** Responde un comercio (commerce) o un prestador sin tienda (service). */
  commerce: { id: string; name: string; slug: string | null } | null
  service?: { id: string; name: string } | null
  provider?: { firstName: string } | null
}

export interface WantedPostRow {
  id: string
  text: string
  municipality: string | null
  parish: string | null
  status: 'OPEN' | 'CLOSED'
  expiresAt: string
  createdAt: string
  responses: WantedResponseRow[]
}

export interface WantedFeedRow {
  id: string
  text: string
  parish: string | null
  createdAt: string
  responded: boolean
}

/** Mismo criterio que el servidor: entre 4 y 200 caracteres sin espacios sobrantes. */
export function isValidWantedText(text: string): boolean {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length >= 4 && clean.length <= 200
}

/** Estado legible de una búsqueda propia. */
export function wantedStateLabel(post: Pick<WantedPostRow, 'status' | 'expiresAt' | 'responses'>, now: number = Date.now()): string {
  if (post.status === 'CLOSED') return 'Cerrada'
  const ms = new Date(post.expiresAt).getTime() - now
  if (ms <= 0) return 'Vencida'
  const days = Math.ceil(ms / 86400000)
  const left = days === 1 ? 'vence mañana' : `quedan ${days} días`
  const n = post.responses.length
  const who = n === 0 ? 'sin respuestas todavía' : n === 1 ? '1 respuesta' : `${n} respuestas`
  return `${who} · ${left}`
}

/** Una búsqueda sigue abierta si no está cerrada ni vencida. */
export function isWantedOpen(post: Pick<WantedPostRow, 'status' | 'expiresAt'>, now: number = Date.now()): boolean {
  return post.status === 'OPEN' && new Date(post.expiresAt).getTime() > now
}

/** Enlace de quien respondió: su tienda (si tiene slug) o su servicio. */
export function wantedStoreLink(r: Pick<WantedResponseRow, 'commerce' | 'service'>): string | null {
  if (r.commerce) return r.commerce.slug ? `/loja/${r.commerce.slug}` : null
  return r.service ? `/servicio/${r.service.id}` : null
}

/** Quién respondió: el comercio, o el prestador con el nombre de su servicio. */
export function wantedResponderName(r: Pick<WantedResponseRow, 'commerce' | 'service' | 'provider'>): string {
  if (r.commerce) return r.commerce.name
  const who = r.provider?.firstName ?? 'Un prestador'
  return r.service ? `${who} · ${r.service.name}` : who
}

/** Texto del enlace según quién respondió. */
export function wantedLinkLabel(r: Pick<WantedResponseRow, 'commerce'>): string {
  return r.commerce ? 'Ver tienda' : 'Ver servicio'
}

/** Texto de «Se busca» a partir de lo buscado: espacios limpios y tope de 200; null si no alcanza (menos de 4 letras). */
export function wantedTextFromSearch(term: string): string | null {
  const clean = term.replace(/\s+/g, ' ').trim().slice(0, 200).trim()
  return isValidWantedText(clean) ? clean : null
}
