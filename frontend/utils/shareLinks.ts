// Textos y nombres de archivo al compartir la tienda o el perfil. Aparte del
// componente para poder probarlos.

export type ShareTarget = 'store' | 'profile'

/** Mensaje de WhatsApp: la tienda invita a pedir; el perfil, a conocer. */
export function shareMessage(target: ShareTarget, title: string | undefined, url: string): string {
  const name = title?.trim()
  if (target === 'profile') {
    return name ? `Conoce a ${name} en WorkPlace 👉 ${url}` : `Conóceme en WorkPlace 👉 ${url}`
  }
  return name ? `Mira ${name} en WorkPlace y haz tu pedido aquí 👉 ${url}` : `Haz tu pedido aquí 👉 ${url}`
}

/** wa.me abre WhatsApp (app o web) con el mensaje listo; no hace falta número. */
export function whatsappLink(target: ShareTarget, title: string | undefined, url: string): string {
  return `https://wa.me/?text=${encodeURIComponent(shareMessage(target, title, url))}`
}

/** «Arepas Ana!» → «arepas-ana» (sin tildes ni símbolos). */
export function slugify(text: string | undefined, fallback = 'tienda'): string {
  return (
    (text ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || fallback
  )
}

export function shareFileName(kind: 'qr' | 'cartel' | 'estado', title: string | undefined, target: ShareTarget): string {
  return `${kind}-${slugify(title)}${target === 'profile' ? '-perfil' : ''}.png`
}

/** Mensaje de WhatsApp al compartir la ficha pública de un servicio. */
export function shareServiceMessage(name: string | undefined, url: string): string {
  const n = name?.trim()
  return n ? `Mira este servicio en WorkPlace: ${n} 👉 ${url}` : `Mira este servicio en WorkPlace 👉 ${url}`
}
