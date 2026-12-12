import { buildSitemapXml, type SitemapEntries } from '../utils/sitemap'

// Sitemap de tiendas y perfiles públicos. Si el backend no responde se sirve
// solo la portada (nunca un error: un 5xx en el sitemap perjudica al sitio).
export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const siteUrl = String(config.public.siteUrl || '').replace(/\/$/, '')
  const apiBase = (process.env.API_URL || (config.public.apiUrl as string) || '').replace(/\/$/, '')

  let entries: SitemapEntries = { stores: [], profiles: [] }
  if (apiBase.startsWith('http')) {
    try {
      entries = await $fetch<SitemapEntries>(`${apiBase}/catalog/sitemap`, { timeout: 5000 })
    } catch {
      // se entrega el sitemap mínimo
    }
  }
  setResponseHeader(event, 'content-type', 'application/xml; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'public, max-age=3600')
  return buildSitemapXml(siteUrl, entries)
})
