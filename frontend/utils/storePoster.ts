// Cartel imprimible con el QR de la tienda (para pegar en el local, el
// mostrador o una vitrina). Se dibuja en un canvas: sin dependencias nuevas y
// funciona sin conexión. Proporción A4 vertical.

export interface PosterOptions {
  title: string
  url: string
  qrDataUrl: string
  // Color de marca de la tienda; el cartel usa su variante oscura en la franja.
  brand?: string
  headline?: string
}

export const POSTER_SIZE = { width: 1240, height: 1754 } as const

/** Recorta con «…» para que el texto quepa en `maxWidth`. */
export function fitText(measure: (t: string) => number, text: string, maxWidth: number): string {
  if (measure(text) <= maxWidth) return text
  let t = text
  while (t.length > 1 && measure(`${t}…`) > maxWidth) t = t.slice(0, -1)
  return `${t}…`
}

/** Quita el protocolo para mostrar la dirección corta y legible. */
export function shortUrl(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '')
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('No se pudo cargar el QR'))
    img.src = src
  })
}

export async function renderPoster(opts: PosterOptions): Promise<string> {
  const { width: W, height: H } = POSTER_SIZE
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Tu navegador no puede crear la imagen')
  const brand = opts.brand || '#dc2626'

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, W, H)

  // Franja superior con el color de la marca.
  ctx.fillStyle = brand
  ctx.fillRect(0, 0, W, 360)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 54px sans-serif'
  ctx.fillText(opts.headline ?? 'Haz tu pedido aquí', W / 2, 120)
  ctx.font = 'bold 104px sans-serif'
  ctx.fillText(fitText((t) => ctx.measureText(t).width, opts.title, W - 160), W / 2, 260)

  // QR centrado sobre un marco blanco.
  const qr = await loadImage(opts.qrDataUrl)
  const size = 860
  const x = (W - size) / 2
  const y = 470
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#e5e7eb'
  ctx.lineWidth = 6
  ctx.strokeRect(x - 40, y - 40, size + 80, size + 80)
  ctx.imageSmoothingEnabled = false // bordes nítidos: un QR borroso no se escanea
  ctx.drawImage(qr, x, y, size, size)

  ctx.fillStyle = '#111827'
  ctx.font = 'bold 64px sans-serif'
  ctx.fillText('Escanea con la cámara de tu celular', W / 2, y + size + 160)
  ctx.fillStyle = '#4b5563'
  ctx.font = '44px sans-serif'
  ctx.fillText(fitText((t) => ctx.measureText(t).width, shortUrl(opts.url), W - 160), W / 2, y + size + 240)

  ctx.fillStyle = '#9ca3af'
  ctx.font = '36px sans-serif'
  ctx.fillText('Catálogo y pedidos en WorkPlace', W / 2, H - 80)

  return canvas.toDataURL('image/png')
}
