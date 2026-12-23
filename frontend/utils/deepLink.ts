/**
 * Enlaces que abren la app (Android App Links). Las rutas públicas que la gente
 * comparte por WhatsApp —tienda, producto, perfil, servicio, presupuesto— y el
 * registro con invitación deben abrir la app si está instalada.
 *
 * ⚠️ DEEP_LINK_PATH_PREFIXES debe coincidir con los `pathPrefix` del
 * intent-filter de `android-backup/AndroidManifest.xml`.
 */
export const DEEP_LINK_HOSTS = ['playrke.com']

export const DEEP_LINK_PATH_PREFIXES = [
  '/reset-password',
  '/verify-email',
  '/register', // /register?ref=CODIGO (invitaciones)
  '/loja', // tienda y producto
  '/p', // perfil público (/p/usuario)
  '/pro',
  '/servicio',
  '/presupuesto',
]

function underPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

/**
 * Ruta interna (`/loja/abasto?x=1`) a la que navegar al abrirse la app con
 * `url`, o null si no es un enlace nuestro. Se valida aunque Android ya filtre
 * por el manifest: el evento también puede llegar con otros esquemas.
 */
export function deepLinkTarget(
  url: string,
  hosts: string[] = DEEP_LINK_HOSTS,
  prefixes: string[] = DEEP_LINK_PATH_PREFIXES,
): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:') return null
  if (!hosts.includes(parsed.hostname)) return null
  if (!prefixes.some((prefix) => underPrefix(parsed.pathname, prefix))) return null
  return `${parsed.pathname}${parsed.search}`
}
