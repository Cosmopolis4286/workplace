import { isCrawler } from '../utils/profile-seo'
import { buildServiceHtml, parseServicePath, type SeoService } from '../utils/service-seo'

// Sirve el HTML con metaetiquetas de /servicio/:id únicamente a rastreadores y
// vistas previas. Para personas no hace nada y la app (SPA) se entrega igual.
export default defineEventHandler(async (event) => {
  if (event.method !== 'GET') return
  const id = parseServicePath(event.path)
  if (!id) return
  if (!isCrawler(getRequestHeader(event, 'user-agent'))) return

  const config = useRuntimeConfig(event)
  const apiBase = (process.env.API_URL || (config.public.apiUrl as string) || '').replace(/\/$/, '')
  if (!apiBase.startsWith('http')) return

  try {
    // Sin sesión: un servicio inactivo responde 404 y no se filtra a los rastreadores.
    const service = await $fetch<SeoService>(`${apiBase}/services/catalog/${encodeURIComponent(id)}`, { timeout: 4000 })
    const siteUrl = String(config.public.siteUrl || '').replace(/\/$/, '')
    setResponseHeader(event, 'content-type', 'text/html; charset=utf-8')
    setResponseHeader(event, 'cache-control', 'public, max-age=300')
    return buildServiceHtml({ service, siteUrl, assetBase: apiBase.replace(/\/api$/, '') })
  } catch {
    return
  }
})
