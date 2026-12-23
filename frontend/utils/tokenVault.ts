/**
 * Dónde viven los tokens de sesión dentro de la app nativa.
 *
 * En la web van en cookies httpOnly (el JS no los toca). En la app Capacitor no
 * hay cookies de sesión, así que hasta ahora estaban en `localStorage`: texto
 * plano en el almacenamiento del WebView, legible por cualquier script de la
 * página y por una copia de respaldo del teléfono. Ahora van en el almacén
 * seguro del sistema (Android Keystore, AES-GCM) y `localStorage` solo queda
 * como respaldo si ese almacén falla.
 *
 * Límite honesto: esto protege el dato en reposo (copias de respaldo, root,
 * lectura del almacenamiento). No protege contra un XSS, porque el JS de la
 * propia app sí puede pedirle el token al almacén.
 */
export interface TokenPair {
  accessToken: string
  refreshToken: string
}

export interface SecureKeyValueStore {
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
  remove(key: string): Promise<void>
}

export type LegacyStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export const ACCESS_KEY = 'auth_access_token'
export const REFRESH_KEY = 'auth_refresh_token'

export function createTokenVault(secure: SecureKeyValueStore, legacy: LegacyStorage) {
  // Las operaciones se encolan: un `clear()` del cierre de sesión no puede
  // terminar DESPUÉS del `save()` de un inicio de sesión inmediato y borrarlo.
  let queue: Promise<unknown> = Promise.resolve()
  function serial<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(task, task)
    queue = run.catch(() => undefined)
    return run
  }

  function readLegacy(): TokenPair | null {
    const accessToken = legacy.getItem(ACCESS_KEY)
    const refreshToken = legacy.getItem(REFRESH_KEY)
    return accessToken && refreshToken ? { accessToken, refreshToken } : null
  }

  function removeLegacy(): void {
    legacy.removeItem(ACCESS_KEY)
    legacy.removeItem(REFRESH_KEY)
  }

  async function writeSecure(pair: TokenPair): Promise<void> {
    await secure.set(ACCESS_KEY, pair.accessToken)
    await secure.set(REFRESH_KEY, pair.refreshToken)
  }

  async function wipeSecure(): Promise<void> {
    await secure.remove(ACCESS_KEY).catch(() => undefined)
    await secure.remove(REFRESH_KEY).catch(() => undefined)
  }

  /**
   * Tokens guardados, o null. Si solo existen en `localStorage` (versión
   * anterior de la app) los pasa al almacén seguro y borra la copia en claro;
   * si el almacén falla, los conserva ahí para no cerrarle la sesión a nadie.
   */
  function load(): Promise<TokenPair | null> {
    return serial(async () => {
      let stored: TokenPair | null = null
      try {
        const [accessToken, refreshToken] = await Promise.all([secure.get(ACCESS_KEY), secure.get(REFRESH_KEY)])
        if (accessToken && refreshToken) stored = { accessToken, refreshToken }
      } catch {
        // Almacén ilegible (clave del Keystore invalidada, copia restaurada en
        // otro teléfono): se trata como "sin sesión guardada".
        await wipeSecure()
      }
      if (stored) {
        removeLegacy()
        return stored
      }

      const old = readLegacy()
      if (!old) return null
      try {
        await writeSecure(old)
        removeLegacy()
      } catch (err) {
        console.warn('[tokenVault] No se pudo migrar al almacén seguro; se conserva localStorage.', err)
      }
      return old
    })
  }

  /** Guarda el par. Si el almacén seguro falla, cae a localStorage (la sesión sigue). */
  function save(pair: TokenPair): Promise<void> {
    return serial(async () => {
      try {
        await writeSecure(pair)
        removeLegacy()
      } catch (err) {
        console.warn('[tokenVault] Almacén seguro no disponible; se usa localStorage.', err)
        legacy.setItem(ACCESS_KEY, pair.accessToken)
        legacy.setItem(REFRESH_KEY, pair.refreshToken)
      }
    })
  }

  /** Borra los tokens de los dos sitios (cierre de sesión). */
  function clear(): Promise<void> {
    return serial(async () => {
      removeLegacy()
      await wipeSecure()
    })
  }

  return { load, save, clear }
}
