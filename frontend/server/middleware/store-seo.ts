import { isCrawler } from '../utils/profile-seo'
import { buildStoreHtml, parseStorePath, type SeoStore } from '../utils/store-seo'

// Sirve el HTML con metaetiquetas de /loja/:slug únicamente a rastreadores y
// vistas previas. Para personas no hace nada y la app (SPA) se entrega igual.
export default defineEventHandler(async (event) => {
  if (event.method !== 'GET') return
  const slug = parseStorePath(event.path)
  if (!slug) return
  if (!isCrawler(getRequestHeader(event, 'user-agent'))) return

  const config = useRuntimeConfig(event)
  const apiBase = (process.env.API_URL || (config.public.apiUrl as string) || '').replace(/\/$/, '')
  if (!apiBase.startsWith('http')) return

  try {
    // Sin sesión: una tienda oculta responde 404 y no se filtra a los rastreadores.
    const res = await $fetch<{ data: SeoStore }>(
      `${apiBase}/catalog/store/${encodeURIComponent(slug)}`,
      { timeout: 4000 },
    )
    const siteUrl = String(config.public.siteUrl || '').replace(/\/$/, '')
    setResponseHeader(event, 'content-type', 'text/html; charset=utf-8')
    setResponseHeader(event, 'cache-control', 'public, max-age=300')
    return buildStoreHtml({
      store: res.data,
      siteUrl,
      assetBase: apiBase.replace(/\/api$/, ''),
    })
  } catch {
    // Tienda inexistente/oculta o backend caído: se entrega la app normal.
    return
  }
})
