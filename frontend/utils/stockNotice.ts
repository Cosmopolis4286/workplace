export interface StockNotice {
  id: string
  text: string
  notified: number
  createdAt: string
}

/** Mismo criterio que el servidor: entre 3 y 140 caracteres sin contar espacios sobrantes. */
export function isValidStockNotice(text: string): boolean {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length >= 3 && clean.length <= 140
}

/** «hace 2 h · a 12 seguidores» para la lista de avisos enviados. */
export function noticeMeta(n: Pick<StockNotice, 'notified' | 'createdAt'>, now: number = Date.now()): string {
  const mins = Math.max(0, Math.round((now - new Date(n.createdAt).getTime()) / 60000))
  const when = mins < 60 ? `hace ${Math.max(1, mins)} min` : mins < 1440 ? `hace ${Math.round(mins / 60)} h` : `hace ${Math.round(mins / 1440)} d`
  const who = n.notified === 1 ? 'a 1 seguidor' : `a ${n.notified} seguidores`
  return `${when} · ${who}`
}
