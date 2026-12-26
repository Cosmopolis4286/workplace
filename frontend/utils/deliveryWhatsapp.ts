/**
 * Mensajes de WhatsApp para entregas. Todos se mandan desde el propio
 * WhatsApp de quien toca el botón (wa.me abre el chat con el texto listo): la
 * app no escribe a nadie ni guarda la conversación.
 */
import { toWhatsappNumber } from './fiadoReminder'

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name

/** Enlace wa.me con texto; sin número abre WhatsApp para elegir el contacto. */
export function deliveryWhatsappUrl(phone: string | null | undefined, text: string) {
  const number = toWhatsappNumber(phone)
  return `https://wa.me/${number ?? ''}?text=${encodeURIComponent(text)}`
}

/** El comercio avisa al cliente según el estado de la entrega. */
export function commerceToCustomerText(opts: {
  customerName: string
  commerceName?: string | null
  orderNumber: string
  status: string
  driverName?: string | null
  deliveryCode?: string | null
}) {
  const name = firstName(opts.customerName)
  const from = opts.commerceName?.trim() ? ` de ${opts.commerceName.trim()}` : ''
  const driver = opts.driverName?.trim() ? ` con ${opts.driverName.trim()}` : ''
  let body: string
  switch (opts.status) {
    case 'IN_TRANSIT':
      body = `tu pedido ${opts.orderNumber}${from} ya va en camino${driver}.`
      break
    case 'PICKING_UP':
    case 'ASSIGNED':
      body = `tu pedido ${opts.orderNumber}${from} ya tiene repartidor${driver} y sale en breve.`
      break
    default:
      body = `estamos preparando tu pedido ${opts.orderNumber}${from} y te avisamos cuando salga.`
  }
  const code = opts.deliveryCode
    ? ` Cuando llegue, dale al repartidor este código: ${opts.deliveryCode}.`
    : ''
  return `Hola ${name}, ${body}${code} ¡Gracias!`
}

/** El repartidor avisa al cliente. */
export function driverToCustomerText(opts: {
  customerName: string
  orderNumber: string
  kind: 'onTheWay' | 'arrived'
  driverName?: string | null
}) {
  const name = firstName(opts.customerName)
  const who = opts.driverName?.trim() ? ` Soy ${opts.driverName.trim()}, tu repartidor.` : ''
  return opts.kind === 'arrived'
    ? `Hola ${name}, ya llegué con tu pedido ${opts.orderNumber}.${who} ¿Me abres?`
    : `Hola ${name}, voy en camino con tu pedido ${opts.orderNumber}.${who} Te aviso al llegar.`
}

const money = (n: number) =>
  '$' + new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)

/** El repartidor le resume al comercio lo que tiene por rendir. */
export function driverSettlementText(opts: {
  driverName?: string | null
  deliveriesCount: number
  cashCollected: number
  earnings: number
  net: number
}) {
  const who = opts.driverName?.trim() ? ` Soy ${opts.driverName.trim()}.` : ''
  const n = opts.deliveriesCount
  const base = `Hola, te resumo mis entregas por rendir:${who} ${n} entrega${n === 1 ? '' : 's'}, cobré ${money(opts.cashCollected)} en efectivo y mi ganancia por envíos es ${money(opts.earnings)}.`
  if (opts.net > 0) return `${base} Te debo entregar ${money(opts.net)}. ¿Cuándo nos vemos?`
  if (opts.net < 0) return `${base} Tú me debes ${money(Math.abs(opts.net))}. ¿Cuándo te lo puedo cobrar?`
  return `${base} Queda todo justo: no hay nada que entregar. ¿Cerramos la rendición?`
}

/**
 * El comercio le avisa al repartidor que tiene una entrega asignada. No lleva
 * el teléfono del cliente: el repartidor lo ve en «Mis entregas».
 */
export function commerceToDriverText(opts: {
  driverName: string
  commerceName?: string | null
  orderNumber: string
  address: string
  note?: string | null
}) {
  const name = firstName(opts.driverName)
  const from = opts.commerceName?.trim() ? ` de ${opts.commerceName.trim()}` : ''
  const note = opts.note?.trim() ? ` Nota: ${opts.note.trim()}.` : ''
  return `Hola ${name}, tienes una entrega nueva${from}: pedido ${opts.orderNumber} a ${opts.address.trim()}.${note} Ábrela en «Mis entregas» de WorkPlace y avísame cuando salgas.`
}
