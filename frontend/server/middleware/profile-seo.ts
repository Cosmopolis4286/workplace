import { buildProfileHtml, isCrawler, parseProfilePath, type SeoProfile } from '../utils/profile-seo'

// Sirve el HTML con metaetiquetas de /p/:username únicamente a rastreadores y
// vistas previas. Para personas no hace nada y la app (SPA) se entrega igual.
export default defineEventHandler(async (event) => {
  if (event.method !== 'GET') return
  const username = parseProfilePath(event.path)
  if (!username) return
  if (!isCrawler(getRequestHeader(event, 'user-agent'))) return

  const config = useRuntimeConfig(event)
  const apiBase = (process.env.API_URL || (config.public.apiUrl as string) || '').replace(/\/$/, '')
  if (!apiBase.startsWith('http')) return

  try {
    const profile = await $fetch<SeoProfile>(
      `${apiBase}/profiles/${encodeURIComponent(username)}`,
      { timeout: 4000 },
    )
    const siteUrl = String(config.public.siteUrl || '').replace(/\/$/, '')
    setResponseHeader(event, 'content-type', 'text/html; charset=utf-8')
    setResponseHeader(event, 'cache-control', 'public, max-age=300')
    return buildProfileHtml({
      profile,
      siteUrl,
      assetBase: apiBase.replace(/\/api$/, ''),
    })
  } catch {
    // Perfil inexistente o backend caído: se entrega la app normal.
    return
  }
})
