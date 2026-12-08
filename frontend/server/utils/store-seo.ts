// SEO de la tienda pública (/loja/:slug).
//
// Misma idea que profile-seo: la app es SPA y WhatsApp/Facebook/Google no
// ejecutan JavaScript, así que el enlace de una tienda compartido por WhatsApp
// salía sin título ni imagen. Este HTML mínimo se sirve SOLO a rastreadores
// (ver server/middleware/store-seo.ts); las personas siguen recibiendo la app.
import { absolute, escapeHtml, safeJson } from './profile-seo'

export interface SeoStore {
  name: string
  slug: string
  type?: string | null
  description?: string | null
  address?: string | null
  avgRating?: number | null
  reviewsCount?: number
  productCount?: number
  user?: { avatar?: string | null; coverImage?: string | null } | null
}

/** Solo slugs con la forma esperada llegan a la petición al backend. */
export function parseStorePath(path: string): string | null {
  const m = /^\/loja\/([A-Za-z0-9_-]{1,80})\/?$/.exec(path.split('?')[0])
  return m ? m[1] : null
}

function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

export function buildStoreHtml(opts: { store: SeoStore; siteUrl: string; assetBase: string }): string {
  const { store, siteUrl, assetBase } = opts
  const title = `${store.name} | WorkPlace`
  const fallback = store.productCount
    ? `Catálogo de ${store.name} en WorkPlace · ${store.productCount} productos`
    : `Catálogo de ${store.name} en WorkPlace`
  const description = clip(store.description || fallback, 200)
  const url = `${siteUrl}/loja/${store.slug}`
  const image = absolute(assetBase, store.user?.avatar) || absolute(assetBase, store.user?.coverImage)

  const hasRating = !!store.avgRating && (store.reviewsCount ?? 0) > 0
  const structured: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Store',
    name: store.name,
    url,
    ...(store.type && { description: store.type }),
    ...(image && { image }),
    ...(store.address && { address: store.address }),
    ...(hasRating && {
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: store.avgRating,
        reviewCount: store.reviewsCount,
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
<meta property="og:title" content="${escapeHtml(store.name)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(url)}">
${image ? `<meta property="og:image" content="${escapeHtml(image)}">` : ''}
<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">
<script type="application/ld+json">${safeJson(structured)}</script>
</head>
<body>
<h1>${escapeHtml(store.name)}</h1>
<p>${escapeHtml(description)}</p>
</body>
</html>`
}
