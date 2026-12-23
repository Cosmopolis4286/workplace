// Enlaces y textos para compartir un lote y para que quien reservó sin cuenta
// siga su pedido. Aparte de las pantallas para probarlos.

export function lotUrl(origin: string, lotId: string): string {
  return `${origin.replace(/\/$/, '')}/lote/${lotId}`
}

export function guestOrderUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, '')}/reserva/${token}`
}

const usd = (n: number) => '$' + n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString('es-VE', { day: 'numeric', month: 'long' })

interface ShareLot {
  title: string
  cutoffAt: string
  deliveryAt: string
  products: { name: string; pricePerKg: number; currencyCode?: string }[]
}

/** Mensaje para mandar el lote por WhatsApp: qué es, precios, fecha de corte y el enlace. */
export function lotShareText(lot: ShareLot, url: string): string {
  const prices = lot.products
    .slice(0, 4)
    .map(p => `${p.name} ${p.currencyCode && p.currencyCode !== 'USD' ? `${p.currencyCode} ${p.pricePerKg}` : usd(p.pricePerKg)}/kg`)
    .join(', ')
  return `Reserva «${lot.title}»: ${prices}. Reservas hasta el ${dayLabel(lot.cutoffAt)}, entrega ${dayLabel(lot.deliveryAt)}. Reserva aquí sin crear cuenta: ${url}`
}

/**
 * wa.me hacia un número concreto con el mensaje listo. Los números locales de
 * Venezuela (0414…, 414…) llevan el 58 delante: sin él WhatsApp no los encuentra.
 */
export function whatsappTo(phone: string | null | undefined, text: string): string {
  let d = (phone ?? '').replace(/\D/g, '')
  if (d.startsWith('00')) d = d.slice(2)
  if (d.length === 11 && d.startsWith('0')) d = `58${d.slice(1)}`
  else if (d.length === 10) d = `58${d}`
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`
}

/** Mensaje del organizador a quien reservó por enlace. */
export function guestContactText(name: string, lotTitle: string): string {
  const first = name.trim().split(/\s+/)[0] || 'hola'
  return `Hola ${first}, te escribo por tu reserva en «${lotTitle}».`
}

/** Mensaje del invitado al organizador para coordinar el adelanto. */
export function guestToOrganizerText(lotTitle: string, name: string): string {
  return `Hola, soy ${name.trim()}. Reservé en «${lotTitle}» y quiero coordinar el pago del adelanto.`
}

const KEY = 'workplace.guestLotOrders'

/** Reservas sin cuenta de este navegador: lote → token (para volver a verlas). */
export function readGuestOrders(storage: Pick<Storage, 'getItem'> | null): Record<string, string> {
  try {
    const raw = storage?.getItem(KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

export function saveGuestOrder(storage: Pick<Storage, 'getItem' | 'setItem'> | null, lotId: string, token: string): void {
  if (!storage) return
  try {
    storage.setItem(KEY, JSON.stringify({ ...readGuestOrders(storage), [lotId]: token }))
  } catch { /* sin almacenamiento: el enlace igual se muestra al reservar */ }
}
