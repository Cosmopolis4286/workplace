import { isCrawler } from '../utils/profile-seo'
import { buildNexoHtml, parseNexoPath, type SeoNexoPost } from '../utils/nexo-seo'

// Sirve el HTML con la vista previa de /nexo/:id únicamente a rastreadores y
// vistas previas (WhatsApp, Telegram…). Para personas no hace nada y la app (SPA)
// se entrega igual.
export default defineEventHandler(async (event) => {
  if (event.method !== 'GET') return
  const id = parseNexoPath(event.path)
  if (!id) return
  if (!isCrawler(getRequestHeader(event, 'user-agent'))) return

  const config = useRuntimeConfig(event)
  const apiBase = (process.env.API_URL || (config.public.apiUrl as string) || '').replace(/\/$/, '')
  if (!apiBase.startsWith('http')) return

  try {
    // Sin sesión: solo lo abierto o ya resuelto; lo retirado o en revisión responde 404.
    const res = await $fetch<{ data: SeoNexoPost }>(`${apiBase}/public/community/posts/${encodeURIComponent(id)}`, { timeout: 4000 })
    const siteUrl = String(config.public.siteUrl || '').replace(/\/$/, '')
    setResponseHeader(event, 'content-type', 'text/html; charset=utf-8')
    setResponseHeader(event, 'cache-control', 'public, max-age=300')
    return buildNexoHtml({ post: res.data, siteUrl, assetBase: apiBase.replace(/\/api$/, '') })
  } catch {
    return
  }
})
