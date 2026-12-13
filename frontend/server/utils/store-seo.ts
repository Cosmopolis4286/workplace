// SEO de la tienda pública (/loja/:slug).
//
// Misma idea que profile-seo: la app es SPA y WhatsApp/Facebook/Google no
// ejecutan JavaScript, así que el enlace de una tienda compartido por WhatsApp
// salía sin título ni imagen. Este HTML mínimo se sirve SOLO a rastreadores
// (ver server/middleware/store-seo.ts); las personas siguen recibiendo la app.
import { absolute, escapeHtml, safeJson } from './profile-seo'
import { parseBusinessHours, WEEK_DAYS } from '../../utils/businessHours'
import { safeSocialHref } from '../../utils/safeLink'

export interface SeoStore {
  name: string
  slug: string
  type?: string | null
  description?: string | null
  address?: string | null
  avgRating?: number | null
  reviewsCount?: number
  productCount?: number
  phone?: string | null
  city?: string | null
  state?: string | null
  country?: string | null
  businessHours?: unknown
  socialLinks?: Record<string, unknown> | null
  storeLogo?: string | null
  storeBanner?: string | null
  user?: { avatar?: string | null; coverImage?: string | null; username?: string | null } | null
}

export interface SeoReview {
  rating: number
  comment?: string | null
  createdAt?: string | null
  author?: { firstName?: string | null; lastName?: string | null } | null
}

const SCHEMA_DAYS: Record<string, string> = {
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
}

/** Horario estructurado → openingHoursSpecification de schema.org. */
function openingHours(raw: unknown) {
  const hours = parseBusinessHours(raw)
  if (!hours) return undefined
  const specs = WEEK_DAYS.flatMap(day =>
    hours.days[day].map(r => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: SCHEMA_DAYS[day],
      opens: r.open,
      closes: r.close,
    })),
  )
  return specs.length ? specs : undefined
}

/** Solo slugs con la forma esperada llegan a la petición al backend. */
export function parseStorePath(path: string): string | null {
  const m = /^\/loja\/([A-Za-z0-9_-]{1,80})\/?$/.exec(path.split('?')[0])
  return m ? m[1] : null
}

/** /loja/:slug/p/:id → { slug, id } si tiene la forma esperada. */
export function parseProductPath(path: string): { slug: string; id: string } | null {
  const m = /^\/loja\/([A-Za-z0-9_-]{1,80})\/p\/([A-Za-z0-9_-]{1,64})\/?$/.exec(path.split('?')[0])
  return m ? { slug: m[1], id: m[2] } : null
}

export interface SeoProduct {
  id: string
  name: string
  description?: string | null
  price: number | string
  image?: string | null
  brand?: string | null
  status?: string
  category?: { name?: string | null } | null
  commerce: { name: string; slug?: string | null; settings?: { currency?: string | null } | null }
}

export function buildProductHtml(opts: { product: SeoProduct; slug: string; siteUrl: string; assetBase: string }): string {
  const { product, slug, siteUrl, assetBase } = opts
  const url = `${siteUrl}/loja/${slug}/p/${product.id}`
  const image = absolute(assetBase, product.image)
  const price = Number(product.price)
  const currency = product.commerce.settings?.currency === 'VES' ? 'VES' : 'USD'
  const title = `${product.name} · ${product.commerce.name} | WorkPlace`
  const description = clip(
    product.description || `${product.name} en ${product.commerce.name}. Pídelo en WorkPlace.`,
    200,
  )
  const structured: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    url,
    description,
    ...(image && { image }),
    ...(product.brand && { brand: { '@type': 'Brand', name: product.brand } }),
    ...(product.category?.name && { category: product.category.name }),
    ...(Number.isFinite(price) && {
      offers: {
        '@type': 'Offer',
        price: price.toFixed(2),
        priceCurrency: currency,
        url,
        availability: 'https://schema.org/InStock',
        seller: { '@type': 'Organization', name: product.commerce.name },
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
<meta property="og:type" content="product">
<meta property="og:site_name" content="WorkPlace">
<meta property="og:title" content="${escapeHtml(product.name)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(url)}">
${image ? `<meta property="og:image" content="${escapeHtml(image)}">` : ''}
<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">
<script type="application/ld+json">${safeJson(structured)}</script>
</head>
<body>
<h1>${escapeHtml(product.name)}</h1>
<p>${escapeHtml(description)}</p>
</body>
</html>`
}

function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

export function buildStoreHtml(opts: { store: SeoStore; siteUrl: string; assetBase: string; reviews?: SeoReview[] }): string {
  const { store, siteUrl, assetBase } = opts
  // Solo reseñas con puntuación válida; el comentario se recorta.
  const reviews = (opts.reviews ?? []).filter(r => Number.isInteger(r.rating) && r.rating >= 1 && r.rating <= 5).slice(0, 5)
  const sameAs = Object.entries(store.socialLinks ?? {})
    .map(([network, raw]) => safeSocialHref(network, raw))
    .filter((u): u is string => !!u)
  // La dirección suele traer ya la ciudad ("…, Chacao, Caracas"): no se repite.
  const addressText = (store.address ?? '').toLowerCase()
  const addressParts = [
    store.address,
    ...[store.city, store.state, store.country].filter(p => p && !addressText.includes(p.toLowerCase())),
  ].filter(Boolean)
  const title = `${store.name} | WorkPlace`
  const fallback = store.productCount
    ? `Catálogo de ${store.name} en WorkPlace · ${store.productCount} productos`
    : `Catálogo de ${store.name} en WorkPlace`
  const description = clip(store.description || fallback, 200)
  const url = `${siteUrl}/loja/${store.slug}`
  const image =
    absolute(assetBase, store.storeLogo) ||
    absolute(assetBase, store.user?.avatar) ||
    absolute(assetBase, store.storeBanner) ||
    absolute(assetBase, store.user?.coverImage)

  const hasRating = !!store.avgRating && (store.reviewsCount ?? 0) > 0
  const structured: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Store',
    name: store.name,
    url,
    ...(store.type && { description: store.type }),
    ...(image && { image }),
    ...(addressParts.length && { address: addressParts.join(', ') }),
    ...(store.phone && { telephone: store.phone }),
    ...(openingHours(store.businessHours) && { openingHoursSpecification: openingHours(store.businessHours) }),
    ...(sameAs.length && { sameAs }),
    ...(reviews.length && {
      review: reviews.map(r => ({
        '@type': 'Review',
        reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5 },
        ...(r.comment && { reviewBody: clip(r.comment, 300) }),
        ...(r.createdAt && { datePublished: r.createdAt.slice(0, 10) }),
        author: { '@type': 'Person', name: [r.author?.firstName, r.author?.lastName].filter(Boolean).join(' ') || 'Cliente' },
      })),
    }),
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
