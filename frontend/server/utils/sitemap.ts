// sitemap.xml y robots.txt dinámicos: la app es SPA, así que sin esto un buscador
// solo descubre una tienda si alguien la enlaza. El sitemap lista únicamente lo
// que ya es público sin sesión (tiendas publicadas y el perfil de su dueño).
import { escapeHtml } from './profile-seo'

export interface SitemapEntries {
  stores: { slug: string; updatedAt?: string | Date | null }[]
  profiles: { username: string; updatedAt?: string | Date | null }[]
  // Productos con página propia (/loja/:slug/p/:id). Opcional: un backend
  // anterior no lo envía.
  products?: { id: string; slug: string; updatedAt?: string | Date | null }[]
  // Servicios publicados (/servicio/:id). Opcional por el mismo motivo.
  services?: { id: string; updatedAt?: string | Date | null }[]
}

const SLUG = /^[A-Za-z0-9_-]{1,80}$/
const PRODUCT_ID = /^[A-Za-z0-9_-]{1,64}$/
const USERNAME = /^[A-Za-z0-9_.-]{1,50}$/

function lastmod(value?: string | Date | null): string {
  if (!value) return ''
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '' : `<lastmod>${d.toISOString().slice(0, 10)}</lastmod>`
}

export function buildSitemapXml(siteUrl: string, entries: SitemapEntries): string {
  const urls: string[] = [
    `<url><loc>${escapeHtml(siteUrl)}/</loc></url>`,
    `<url><loc>${escapeHtml(siteUrl)}/explorar</loc></url>`,
  ]
  for (const s of entries.stores) {
    if (!SLUG.test(s.slug)) continue
    urls.push(`<url><loc>${escapeHtml(siteUrl)}/loja/${s.slug}</loc>${lastmod(s.updatedAt)}</url>`)
  }
  for (const p of entries.products ?? []) {
    if (!SLUG.test(p.slug) || !PRODUCT_ID.test(p.id)) continue
    urls.push(`<url><loc>${escapeHtml(siteUrl)}/loja/${p.slug}/p/${p.id}</loc>${lastmod(p.updatedAt)}</url>`)
  }
  for (const sv of entries.services ?? []) {
    if (!PRODUCT_ID.test(sv.id)) continue
    urls.push(`<url><loc>${escapeHtml(siteUrl)}/servicio/${sv.id}</loc>${lastmod(sv.updatedAt)}</url>`)
  }
  for (const p of entries.profiles) {
    if (!USERNAME.test(p.username)) continue
    urls.push(`<url><loc>${escapeHtml(siteUrl)}/p/${p.username}</loc>${lastmod(p.updatedAt)}</url>`)
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>`
}

// Lo público (tiendas, perfiles, páginas legales) se indexa; las áreas con
// sesión no aportan nada a un buscador y se excluyen.
export function buildRobotsTxt(siteUrl: string): string {
  const lines = [
    'User-agent: *',
    'Allow: /$',
    'Allow: /explorar',
    'Allow: /servicio/',
    'Allow: /loja/',
    'Allow: /p/',
    'Allow: /pro/',
    'Disallow: /api/',
    'Disallow: /dashboard',
    'Disallow: /settings',
    'Disallow: /wallet',
    'Disallow: /orders',
    'Disallow: /sales',
    'Disallow: /cash-register',
    'Disallow: /my-',
    'Disallow: /login',
    'Disallow: /register',
  ]
  if (siteUrl) lines.push('', `Sitemap: ${siteUrl}/sitemap.xml`)
  return lines.join('\n') + '\n'
}
