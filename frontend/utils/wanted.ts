export interface WantedResponseRow {
  id: string
  message: string | null
  createdAt: string
  commerce: { id: string; name: string; slug: string | null }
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
  const who = n === 0 ? 'sin respuestas todavía' : n === 1 ? '1 comercio respondió' : `${n} comercios respondieron`
  return `${who} · ${left}`
}

/** Una búsqueda sigue abierta si no está cerrada ni vencida. */
export function isWantedOpen(post: Pick<WantedPostRow, 'status' | 'expiresAt'>, now: number = Date.now()): boolean {
  return post.status === 'OPEN' && new Date(post.expiresAt).getTime() > now
}

/** Enlace de la tienda que respondió; sin slug no hay página pública. */
export function wantedStoreLink(r: Pick<WantedResponseRow, 'commerce'>): string | null {
  return r.commerce.slug ? `/loja/${r.commerce.slug}` : null
}
