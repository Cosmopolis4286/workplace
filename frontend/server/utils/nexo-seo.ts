// Vista previa de una publicación de Nexo (/nexo/:id) al compartirla por
// WhatsApp. La app es SPA: WhatsApp/Telegram no ejecutan JavaScript, así que
// este HTML mínimo se sirve SOLO a rastreadores (ver server/middleware/nexo-seo.ts).
// Las publicaciones vencen, por eso llevan noindex: sirven para la vista previa,
// no para aparecer en Google.
import { absolute, escapeHtml } from './profile-seo'
import { priceLabel, typeMeta } from '../../utils/community'

export interface SeoNexoPost {
  id: string
  type: string
  title: string
  body?: string | null
  priceUsd?: number | null
  municipality?: string | null
  parish?: string | null
  status?: string
  photos?: string[]
  authorName?: string | null
}

/** Solo ids con la forma de un UUID llegan a la petición al backend. */
export function parseNexoPath(path: string): string | null {
  const m = /^\/nexo\/([0-9a-fA-F-]{36})\/?$/.exec(path.split('?')[0])
  return m ? m[1] : null
}

function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

export function buildNexoHtml(opts: { post: SeoNexoPost; siteUrl: string; assetBase: string }): string {
  const { post, siteUrl, assetBase } = opts
  const meta = typeMeta(post.type)
  const url = `${siteUrl}/nexo/${post.id}`
  const image = absolute(assetBase, post.photos?.[0])
  const place = [post.parish, post.municipality].filter(Boolean).join(', ')
  const price = post.type === 'SELL' && post.priceUsd != null ? ` (${priceLabel(post.priceUsd)})` : ''
  const resolved = post.status === 'RESOLVED' ? ' · Ya resuelto' : ''
  const title = `${meta.emoji} ${meta.label}: ${post.title}${price}`
  const intro = [place && `En ${place}`, post.authorName && `por ${post.authorName}`].filter(Boolean).join(' ')
  const description = clip(
    [post.body, `${intro ? `${intro}. ` : ''}Mira y responde en Nexo, la red de tu zona${resolved}.`].filter(Boolean).join(' — '),
    200,
  )
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>${escapeHtml(`${title} | Nexo · WorkPlace`)}</title>
<meta name="description" content="${escapeHtml(description)}">
<meta name="robots" content="noindex">
<link rel="canonical" href="${escapeHtml(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Nexo · WorkPlace">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(url)}">
${image ? `<meta property="og:image" content="${escapeHtml(image)}">` : ''}
<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">
</head>
<body>
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(description)}</p>
</body>
</html>`
}
