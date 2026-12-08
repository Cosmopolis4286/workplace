// SEO del perfil público (/p/:username).
//
// La app es SPA (ssr: false): un rastreador o la vista previa de WhatsApp/
// Facebook recibía una página vacía. Este módulo arma un HTML mínimo con las
// metaetiquetas y los datos estructurados que se sirve SOLO a rastreadores
// (ver server/middleware/profile-seo.ts); las personas siguen recibiendo la app.

export interface SeoProfile {
  username: string
  firstName: string
  lastName: string
  avatar?: string | null
  coverImage?: string | null
  accountType?: string | null
  commerce?: { name?: string | null } | null
  rating?: number | null
  reviewsCount?: number
  followersCount?: number
}

const CRAWLER_UA =
  /(googlebot|bingbot|duckduckbot|yandexbot|baiduspider|facebookexternalhit|facebot|twitterbot|linkedinbot|slackbot|discordbot|telegrambot|whatsapp|pinterest|applebot|embedly|skypeuripreview)/i

export function isCrawler(userAgent: string | undefined | null): boolean {
  return !!userAgent && CRAWLER_UA.test(userAgent)
}

/** Solo nombres de usuario con la forma esperada llegan a la petición al backend. */
export function parseProfilePath(path: string): string | null {
  const m = /^\/p\/([A-Za-z0-9_.-]{1,50})\/?$/.exec(path.split('?')[0])
  return m ? m[1] : null
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// JSON dentro de <script>: "</script>" o "<!--" en un nombre cerrarían el bloque.
export function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, '')
}

export function absolute(base: string, path?: string | null): string | undefined {
  if (!path) return undefined
  return path.startsWith('http') ? path : `${base}${path.startsWith('/') ? '' : '/'}${path}`
}

export function buildProfileHtml(opts: {
  profile: SeoProfile
  siteUrl: string
  assetBase: string
}): string {
  const { profile, siteUrl, assetBase } = opts
  const name = `${profile.firstName} ${profile.lastName}`.trim()
  const business = profile.commerce?.name || null
  const title = `${name} | WorkPlace`
  const description = business
    ? `${name} · ${business} en WorkPlace`
    : `Perfil de ${name} en WorkPlace`
  const url = `${siteUrl}/p/${profile.username}`
  const image = absolute(assetBase, profile.avatar) || absolute(assetBase, profile.coverImage)

  const hasRating = !!profile.rating && (profile.reviewsCount ?? 0) > 0
  const structured: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': business ? 'LocalBusiness' : 'Person',
    name: business || name,
    url,
    ...(image && { image }),
    ...(hasRating && {
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: profile.rating,
        reviewCount: profile.reviewsCount,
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
<meta property="og:type" content="profile">
<meta property="og:site_name" content="WorkPlace">
<meta property="og:title" content="${escapeHtml(name)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(url)}">
${image ? `<meta property="og:image" content="${escapeHtml(image)}">` : ''}
<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">
<script type="application/ld+json">${safeJson(structured)}</script>
</head>
<body>
<h1>${escapeHtml(name)}</h1>
<p>${escapeHtml(description)}</p>
</body>
</html>`
}
