/**
 * ¿`path` es la ruta `route` o una subruta suya? Compara por segmento: con un
 * simple `startsWith`, '/billing-admin' casaba con la regla de '/billing' (el
 * estado de cuenta de los vendedores) y el admin terminaba expulsado al
 * dashboard por una capacidad que no le corresponde.
 */
export function matchesRoute(path: string, route: string): boolean {
  if (route === '/') return path === '/'
  const clean = route.endsWith('/') ? route.slice(0, -1) : route
  return path === clean || path.startsWith(`${clean}/`)
}
