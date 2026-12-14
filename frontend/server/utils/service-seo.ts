// SEO de la ficha pública de un servicio (/servicio/:id): mismo esquema que
// store-seo. WhatsApp/Google no ejecutan JavaScript, así que este HTML mínimo se
// sirve SOLO a rastreadores (ver server/middleware/service-seo.ts).
import { absolute, escapeHtml, safeJson } from './profile-seo'

export interface SeoService {
  id: string
  name: string
  description?: string | null
  price?: number | string | null
  priceUnit?: string | null
  images?: string[]
  category?: { name?: string | null } | null
  user: { firstName?: string | null; lastName?: string | null; city?: string | null; rating?: number | null; reviewsCount?: number }
}

/** Solo ids con la forma esperada llegan a la petición al backend. */
export function parseServicePath(path: string): string | null {
  const m = /^\/servicio\/([A-Za-z0-9_-]{1,64})\/?$/.exec(path.split('?')[0])
  return m ? m[1] : null
}

function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

export function buildServiceHtml(opts: { service: SeoService; siteUrl: string; assetBase: string }): string {
  const { service, siteUrl, assetBase } = opts
  const url = `${siteUrl}/servicio/${service.id}`
  const image = absolute(assetBase, service.images?.[0])
  const provider = `${service.user.firstName ?? ''} ${service.user.lastName ?? ''}`.trim()
  const title = `${service.name}${provider ? ` · ${provider}` : ''} | WorkPlace`
  const description = clip(
    service.description || `${service.name}${provider ? ` por ${provider}` : ''}. Consúltalo en WorkPlace.`,
    200,
  )
  const price = Number(service.price)
  const structured: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: service.name,
    url,
    description,
    ...(image && { image }),
    ...(service.category?.name && { serviceType: service.category.name }),
    ...(provider && { provider: { '@type': 'Person', name: provider } }),
    ...(service.user.city && { areaServed: service.user.city }),
    ...(Number.isFinite(price) && price > 0 && {
      offers: { '@type': 'Offer', price: price.toFixed(2), priceCurrency: 'USD', url },
    }),
    ...((service.user.reviewsCount ?? 0) > 0 && service.user.rating && {
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: service.user.rating,
        reviewCount: service.user.reviewsCount,
      },
    }),
  }
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${escapeHtml(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="WorkPlace">
<meta property="og:title" content="${escapeHtml(service.name)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(url)}">
${image ? `<meta property="og:image" content="${escapeHtml(image)}">` : ''}
<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">
<script type="application/ld+json">${safeJson(structured)}</script>
</head>
<body>
<h1>${escapeHtml(service.name)}</h1>
<p>${escapeHtml(description)}</p>
</body>
</html>`
}
