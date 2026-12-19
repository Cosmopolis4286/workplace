import {
  enqueue,
  isNetworkError,
  isOfflineReadable,
  loadRead,
  saveRead,
} from '../../utils/offlineCache'
import { useOfflineStatus } from './useOfflineStatus'

/**
 * Composable dedicado para manejo de llamadas API
 * Centraliza la lógica de autenticación, retry y errores
 */

// Error con el status HTTP adjunto, para que el llamador pueda distinguir
// "sin sesión válida" (401) de otros fallos sin parsear el mensaje.
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    // Código de negocio del backend (`errorCode`), p. ej. STAFF_2FA_REQUIRED.
    public readonly code?: string,
    // Cuerpo completo del error, para datos extra (p. ej. `productId`).
    public readonly body?: Record<string, any> | null,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/** La acción no llegó al servidor por falta de señal y quedó en cola. */
export class OfflineQueuedError extends Error {
  constructor(public readonly label: string) {
    super(`Sin conexión: "${label}" se enviará cuando vuelva la señal.`)
    this.name = 'OfflineQueuedError'
  }
}

export function useApi() {
  const config = useRuntimeConfig()
  const base = config.public.apiUrl as string
  const { getHeaders, refreshAccessToken, clearSession, user } = useAuth()
  const offline = useOfflineStatus()
  const router = useRouter()

  // FormData fija su propio Content-Type con boundary; forzar 'application/json'
  // rompería el multipart, así que solo se agrega para bodies JSON.
  function buildHeaders(options: RequestInit, isFormData: boolean): Record<string, string> {
    return {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...getHeaders(),
      ...(options.headers as Record<string, string> ?? {}),
    }
  }

  // Nest no escribe body cuando el handler retorna null/undefined (Content-Length: 0),
  // y res.json() lanza sobre un string vacío en vez de resolver a null.
  async function parseJsonBody(res: Response): Promise<any> {
    const text = await res.text()
    return text ? JSON.parse(text) : null
  }

  /**
   * Función principal para llamadas API
   * Maneja automáticamente:
   * - Headers de autenticación
   * - Refresh de token en 401
   * - Retry de requests fallidos
   * - Parseo de errores
   *
   * Por defecto parsea la respuesta como JSON; pasar `parseAs: 'blob'` para
   * descargas binarias (ej. imágenes privadas servidas tras auth).
   */
  async function apiFetch<T>(url: string, options: RequestInit & { parseAs?: 'json' | 'blob' } = {}): Promise<T> {
    const { parseAs = 'json', ...fetchOptions } = options
    const isFormData = typeof FormData !== 'undefined' && fetchOptions.body instanceof FormData
    const headers = buildHeaders(fetchOptions, isFormData)

    const res = await fetch(`${base}${url}`, { ...fetchOptions, headers, credentials: 'include' })

    // Token expirado, intentar refresh
    if (res.status === 401) {
      const refreshed = await refreshAccessToken()
      if (refreshed) {
        const retryHeaders = buildHeaders(fetchOptions, isFormData)
        const retry = await fetch(`${base}${url}`, { ...fetchOptions, headers: retryHeaders, credentials: 'include' })
        if (!retry.ok) {
          const body = await parseJsonBody(retry).catch(() => ({}))
          throw new ApiError(body?.message ?? `Error ${retry.status}`, retry.status)
        }
        return (parseAs === 'blob' ? retry.blob() : parseJsonBody(retry)) as Promise<T>
      }
      // Refresh falló: no hay sesión válida, no tiene sentido reintentar.
      throw new ApiError('No autorizado', 401)
    }

    if (!res.ok) {
      const body = await parseJsonBody(res).catch(() => ({}))
      const message = body?.message ?? `Error ${res.status}`

      // El JWT sigue siendo válido pero la sesión en Redis expiró por
      // inactividad (30 min, ver jwt.strategy.ts) — el backend devuelve 403
      // con este mensaje específico, no 401, así que un refresh de token no
      // lo resuelve (el problema es la sesión, no el JWT). Cualquier otro 403
      // es una regla de negocio (sin permiso para ESA acción puntual) y no
      // debe forzar logout.
      if (res.status === 403 && typeof message === 'string' && message.includes('inactividad')) {
        clearSession()
        router.push('/login')
      }

      // La plataforma exige 2FA al equipo y esta cuenta no lo tiene: se le
      // lleva a Configuración a activarlo (no se cierra la sesión).
      if (res.status === 403 && body?.errorCode === 'STAFF_2FA_REQUIRED') {
        if (router.currentRoute.value.path !== '/settings') {
          router.push({ path: '/settings', query: { activar: '2fa' } })
        }
      }

      throw new ApiError(message, res.status, body?.errorCode, body)
    }

    return (parseAs === 'blob' ? res.blob() : parseJsonBody(res)) as Promise<T>
  }

  /**
   * GET request simplificado
   */
  async function get<T>(url: string, options: RequestInit & { parseAs?: 'json' | 'blob' } = {}): Promise<T> {
    // Sin conexión: las pantallas clave muestran la última copia guardada
    // (ver utils/offlineCache.ts). Solo JSON de rutas marcadas, por usuario.
    const userId = user.value?.id
    const cacheable = !!userId && options.parseAs !== 'blob' && isOfflineReadable(url)
    try {
      const data = await apiFetch<T>(url, { ...options, method: 'GET' })
      if (cacheable) {
        saveRead(userId!, url, data)
        offline.markOnline(true)
      }
      return data
    } catch (err) {
      if (cacheable && isNetworkError(err)) {
        const cached = loadRead<T>(userId!, url)
        if (cached) {
          offline.markOnline(false)
          offline.markServedFromCache(cached.at)
          return cached.data
        }
      }
      if (isNetworkError(err)) offline.markOnline(false)
      throw err
    }
  }

  /**
   * POST request simplificado. Si `body` es FormData se envía tal cual
   * (multipart); cualquier otro valor se serializa como JSON.
   */
  async function post<T>(url: string, body: any, opts: { queueIfOffline?: string } = {}): Promise<T> {
    try {
      return await apiFetch<T>(url, {
        method: 'POST',
        body: body instanceof FormData ? body : JSON.stringify(body),
      })
    } catch (err) {
      // Solo para envíos idempotentes (con identificador propio, p. ej. las
      // ventas de mostrador): cada intento queda en cola, no se pisan entre sí.
      if (opts.queueIfOffline && isNetworkError(err) && user.value?.id && !(body instanceof FormData)) {
        enqueue({ userId: user.value.id, method: 'POST', url, body, label: opts.queueIfOffline }, { keepAll: true })
        offline.markOnline(false)
        offline.refreshPending()
        throw new OfflineQueuedError(opts.queueIfOffline)
      }
      throw err
    }
  }

  /**
   * PUT request simplificado
   */
  async function put<T>(url: string, body: any): Promise<T> {
    return apiFetch<T>(url, {
      method: 'PUT',
      body: body instanceof FormData ? body : JSON.stringify(body),
    })
  }

  /**
   * PATCH request simplificado
   */
  async function patch<T>(url: string, body: any, opts: { queueIfOffline?: string } = {}): Promise<T> {
    try {
      return await apiFetch<T>(url, {
        method: 'PATCH',
        body: body instanceof FormData ? body : JSON.stringify(body),
      })
    } catch (err) {
      // Acciones idempotentes marcadas por el llamador: sin señal se guardan
      // y se envían al volver la conexión (plugins/offline-outbox.client.ts).
      if (opts.queueIfOffline && isNetworkError(err) && user.value?.id && !(body instanceof FormData)) {
        enqueue({ userId: user.value.id, method: 'PATCH', url, body, label: opts.queueIfOffline })
        offline.markOnline(false)
        offline.refreshPending()
        throw new OfflineQueuedError(opts.queueIfOffline)
      }
      throw err
    }
  }

  /**
   * DELETE request simplificado. `body` es opcional: algunos endpoints lo
   * exigen (p. ej. DELETE /wallets/me/pin pide el PIN actual).
   */
  async function del<T>(url: string, body?: unknown): Promise<T> {
    return apiFetch<T>(url, {
      method: 'DELETE',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  }

  return {
    apiFetch,
    get,
    post,
    put,
    patch,
    del,
  }
}
