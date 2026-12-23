/**
 * Aviso de versión nueva de la APK de Android. La APK no pasa por Play Store:
 * se reparte desde el sitio, así que la app tiene que enterarse sola. El
 * SUPERADMIN publica la versión en Ajustes de la plataforma (`app.android`) y la
 * app instalada compara su `versionCode` con ella.
 */
export interface AndroidAppRelease {
  latestVersionCode: number
  latestVersionName: string
  minVersionCode: number
  downloadUrl: string
}

export type UpdateStatus = 'none' | 'available' | 'required'

/** Lee el ajuste público; cualquier cosa rara equivale a "no avisar". */
export function parseAppRelease(raw: unknown): AndroidAppRelease | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  const isCode = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
  if (!isCode(r.latestVersionCode) || !isCode(r.minVersionCode)) return null
  if (typeof r.downloadUrl !== 'string' || r.downloadUrl.length === 0) return null
  return {
    latestVersionCode: r.latestVersionCode,
    minVersionCode: r.minVersionCode,
    latestVersionName: typeof r.latestVersionName === 'string' ? r.latestVersionName : '',
    downloadUrl: r.downloadUrl,
  }
}

/**
 * - none: al día, o no se publicó versión (latestVersionCode 0)
 * - available: hay una más nueva (se puede descartar)
 * - required: la instalada está por debajo del mínimo (no se descarta)
 */
export function updateStatus(installedBuild: number, release: AndroidAppRelease | null): UpdateStatus {
  if (!release || release.latestVersionCode <= 0) return 'none'
  if (!Number.isFinite(installedBuild) || installedBuild <= 0) return 'none'
  if (installedBuild >= release.latestVersionCode) return 'none'
  if (installedBuild < release.minVersionCode) return 'required'
  return 'available'
}

/**
 * Enlace absoluto para abrir en el navegador. Dentro de la app el origen es
 * `https://localhost`, así que una ruta del sitio ("/downloads/x.apk") se
 * resuelve contra el origen de la API. Solo https; lo demás se descarta.
 */
export function resolveDownloadUrl(downloadUrl: string, apiBase: string): string | null {
  try {
    const url = downloadUrl.startsWith('/') && !downloadUrl.startsWith('//')
      ? new URL(downloadUrl, new URL(apiBase).origin)
      : new URL(downloadUrl)
    return url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

const DISMISS_KEY = 'app_update_dismissed'

/** Descartar vale para esa versión: cuando salga otra, vuelve a avisar. */
export function isDismissed(storage: Pick<Storage, 'getItem'>, latestVersionCode: number): boolean {
  return storage.getItem(DISMISS_KEY) === String(latestVersionCode)
}

export function rememberDismissed(storage: Pick<Storage, 'setItem'>, latestVersionCode: number): void {
  storage.setItem(DISMISS_KEY, String(latestVersionCode))
}
