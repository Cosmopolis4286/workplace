import { hydrateNativeSession } from '~/composables/auth/useAuth'

// JWT expira en 15 minutos; refrescamos preventivamente a los 12 para evitar
// que una llamada a mitad de sesión dependa del reintento reactivo en 401.
const REFRESH_INTERVAL = 12 * 60 * 1000

export default defineNuxtPlugin(async () => {
  // App nativa: los tokens viven en el almacén seguro (asíncrono). Hay que
  // tenerlos cargados antes de verificar la sesión o de cualquier petición,
  // si no la primera llamada saldría sin token y cerraría la sesión.
  await hydrateNativeSession()
  const auth = useAuth()
  auth.ensureSessionVerified().catch(() => {})

  let refreshTimer: ReturnType<typeof setTimeout> | null = null

  const scheduleRefresh = () => {
    if (refreshTimer) clearTimeout(refreshTimer)
    if (!auth.isAuthenticated.value) return

    refreshTimer = setTimeout(async () => {
      const refreshed = await auth.refreshAccessToken()
      if (refreshed) scheduleRefresh()
    }, REFRESH_INTERVAL)
  }

  watch(auth.isAuthenticated, (isAuth) => {
    if (isAuth) {
      scheduleRefresh()
    } else if (refreshTimer) {
      clearTimeout(refreshTimer)
      refreshTimer = null
    }
  }, { immediate: true })
})
