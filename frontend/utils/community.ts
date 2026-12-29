// Nexo Comunidad: tipos de publicación, textos y enlaces para compartir.
// Aparte de las pantallas para poder probarlos.

export type PostType = 'NEED' | 'OFFER' | 'SELL' | 'NOTICE' | 'LOST_FOUND' | 'RECOMMEND'

export interface PostTypeMeta {
  value: PostType
  label: string
  emoji: string
  /** Frase corta para el botón de publicar. */
  action: string
  placeholder: string
}

export const POST_TYPES: PostTypeMeta[] = [
  { value: 'NEED', label: 'Necesito', emoji: '🙋', action: 'Necesito algo', placeholder: 'Ej.: Necesito un electricista en El Triunfo' },
  { value: 'OFFER', label: 'Ofrezco o regalo', emoji: '🎁', action: 'Ofrezco o regalo', placeholder: 'Ej.: Regalo una silla en buen estado' },
  { value: 'SELL', label: 'Vendo', emoji: '🏷️', action: 'Vendo algo', placeholder: 'Ej.: Vendo una nevera, funciona bien' },
  { value: 'NOTICE', label: 'Aviso', emoji: '📣', action: 'Aviso de la zona', placeholder: 'Ej.: Mañana no hay agua en la calle principal' },
  { value: 'LOST_FOUND', label: 'Perdido o encontrado', emoji: '🔎', action: 'Perdí o encontré algo', placeholder: 'Ej.: Encontré unas llaves cerca de la plaza' },
  { value: 'RECOMMEND', label: 'Recomiendo', emoji: '⭐', action: 'Recomiendo a alguien', placeholder: 'Ej.: Recomiendo a Luis, buen plomero' },
]

export function typeMeta(type: string): PostTypeMeta {
  return POST_TYPES.find(t => t.value === type) ?? POST_TYPES[3]
}

/** Zona de arranque del piloto. */
export const PILOT_MUNICIPALITY = 'Casacoima'

/** «hace 5 min», «hace 3 h», «hace 2 días»: lo que importa en una red local es lo reciente. */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const diff = Math.max(0, now - new Date(iso).getTime())
  const min = Math.floor(diff / 60_000)
  if (min < 1) return 'ahora'
  if (min < 60) return `hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `hace ${h} h`
  const d = Math.floor(h / 24)
  return d === 1 ? 'hace 1 día' : `hace ${d} días`
}

export function priceLabel(price: number | null | undefined): string {
  if (price == null) return ''
  return price === 0 ? 'Gratis' : '$' + price.toLocaleString('es-VE', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

export function postUrl(origin: string, id: string): string {
  return `${origin.replace(/\/$/, '')}/nexo/${id}`
}

interface ShareablePost {
  type: string
  title: string
  priceUsd?: number | null
  municipality?: string
  parish?: string | null
}

/** Mensaje para mandar una publicación por WhatsApp: qué es, dónde y el enlace. */
export function postShareText(post: ShareablePost, url: string): string {
  const meta = typeMeta(post.type)
  const place = [post.parish, post.municipality].filter(Boolean).join(', ')
  const price = post.type === 'SELL' && post.priceUsd != null ? ` (${priceLabel(post.priceUsd)})` : ''
  return `${meta.emoji} ${meta.label}: ${post.title}${price}${place ? ` — ${place}` : ''}. Míralo aquí: ${url}`
}

/** wa.me hacia el autor (el número ya viene con 58 desde el servidor) con un saludo listo. */
export function contactLink(number: string, title: string): string {
  const text = `Hola, vi tu publicación en Nexo: «${title}».`
  return `https://wa.me/${number.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`
}

export const REPORT_REASONS: { value: string; label: string }[] = [
  { value: 'POLITICS_RELIGION', label: 'Política o religión' },
  { value: 'SCAM', label: 'Parece una estafa' },
  { value: 'OFFENSIVE', label: 'Ofensivo' },
  { value: 'SPAM', label: 'Spam o repetido' },
  { value: 'OTHER', label: 'Otro motivo' },
]

export type HelpfulTier = 'HELPER' | 'USEFUL' | null

/** Insignia del vecino que ayuda: sin ayudas no se muestra nada. */
export function tierLabel(tier: HelpfulTier | undefined): string {
  if (tier === 'USEFUL') return '🤝 Vecino útil'
  if (tier === 'HELPER') return '👍 Ha ayudado'
  return ''
}

/** «Miembro desde marzo de 2026». */
export function memberSince(iso: string): string {
  return new Date(iso).toLocaleDateString('es-VE', { month: 'long', year: 'numeric' })
}

export interface Zone { municipality: string; parish: string }

/** «El Triunfo, Casacoima» o solo «Casacoima» si cubre todo el municipio. */
export function zoneLabel(z: Zone): string {
  return z.parish ? `${z.parish}, ${z.municipality}` : z.municipality
}

export interface LifecyclePost {
  status?: string
  expiresAt?: string | null
  canRenew?: boolean
}

export interface Lifecycle {
  label: string
  tone: 'green' | 'amber' | 'red' | 'gray'
}

/** Estado de una publicación propia en palabras: «Activa · vence en 5 días», «Venció», «En revisión»… */
export function lifecycle(p: LifecyclePost, now: number = Date.now()): Lifecycle {
  if (p.status === 'RESOLVED') return { label: 'Resuelta', tone: 'gray' }
  if (p.status === 'REVIEW') return { label: 'En revisión', tone: 'amber' }
  if (p.status === 'REMOVED') return { label: 'Retirada', tone: 'gray' }
  if (!p.expiresAt) return { label: 'Activa', tone: 'green' }
  const ms = new Date(p.expiresAt).getTime() - now
  if (ms <= 0) return { label: 'Venció', tone: 'red' }
  const days = Math.ceil(ms / 86_400_000)
  if (days <= 1) return { label: 'Vence mañana', tone: 'amber' }
  return { label: `Activa · vence en ${days} días`, tone: days <= 3 ? 'amber' : 'green' }
}

/** Texto del botón «yo también» según el tipo; null si ese tipo no lo admite. */
export function interestLabel(type: string): string | null {
  if (type === 'NEED') return 'Yo también lo necesito'
  if (type === 'NOTICE') return 'A mí también me afecta'
  return null
}

/** «1 vecino más» / «4 vecinos más»; vacío si nadie se sumó. */
export function interestCountLabel(count: number): string {
  if (!count || count < 1) return ''
  return count === 1 ? '1 vecino más' : `${count} vecinos más`
}
