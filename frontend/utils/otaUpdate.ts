/**
 * Actualización en vivo del frontend de la APK de Android (sin reinstalar).
 * El SUPERADMIN publica un paquete (.zip con la web ya compilada) en Ajustes de la
 * plataforma (`app.ota`); la app instalada lo descarga, comprueba su SHA-256 y lo
 * activa en el siguiente arranque. Aquí solo hay lógica pura (sin red ni plugins)
 * para decidir si corresponde instalarlo.
 *
 * Solo cambia HTML/CSS/JS: el código nativo nunca se descarga (política de Google Play).
 */
import { resolveDownloadUrl } from '~/utils/appUpdate'

export interface OtaBundle {
  enabled: boolean
  version: string
  url: string
  checksum: string
  minVersionCode: number
  rolloutPercent: number
}

const VERSION_RE = /^[0-9A-Za-z.+_-]{1,40}$/
const SHA256_RE = /^[0-9a-f]{64}$/

/** Lee el ajuste público; cualquier cosa rara equivale a "no actualizar". */
export function parseOtaBundle(raw: unknown): OtaBundle | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  if (r.enabled !== true) return null
  if (typeof r.version !== 'string' || !VERSION_RE.test(r.version)) return null
  if (typeof r.url !== 'string' || r.url.length === 0) return null
  if (typeof r.checksum !== 'string' || !SHA256_RE.test(r.checksum)) return null
  const code = r.minVersionCode
  if (typeof code !== 'number' || !Number.isInteger(code) || code < 0) return null
  const pct = r.rolloutPercent
  if (typeof pct !== 'number' || !Number.isInteger(pct) || pct < 0 || pct > 100) return null
  return { enabled: true, version: r.version, url: r.url, checksum: r.checksum, minVersionCode: code, rolloutPercent: pct }
}

export interface OtaContext {
  /** Versión del paquete que está corriendo ('builtin' = el que trae la APK). */
  currentVersion: string
  /** versionCode de la APK instalada. */
  installedBuild: number
  /** Número de 0 a 99 fijo para este teléfono (despliegue gradual). */
  bucket: number
  /** Versiones que ya fallaron en este teléfono: no se reintentan. */
  failedVersions: readonly string[]
}

export type OtaDecision =
  | { install: true }
  | { install: false; reason: 'ya-instalada' | 'apk-antigua' | 'fuera-del-despliegue' | 'fallo-previo' | 'build-desconocido' }

export function decideOta(bundle: OtaBundle, ctx: OtaContext): OtaDecision {
  if (ctx.currentVersion === bundle.version) return { install: false, reason: 'ya-instalada' }
  if (ctx.failedVersions.includes(bundle.version)) return { install: false, reason: 'fallo-previo' }
  if (!Number.isFinite(ctx.installedBuild) || ctx.installedBuild <= 0) return { install: false, reason: 'build-desconocido' }
  if (ctx.installedBuild < bundle.minVersionCode) return { install: false, reason: 'apk-antigua' }
  if (ctx.bucket >= bundle.rolloutPercent) return { install: false, reason: 'fuera-del-despliegue' }
  return { install: true }
}

/** Solo https; una ruta del sitio se resuelve contra el origen de la API (dentro de la app el origen es https://localhost). */
export function resolveBundleUrl(url: string, apiBase: string): string | null {
  return resolveDownloadUrl(url, apiBase)
}

// ─── Memoria local ──────────────────────────────────────────────────────────
const BUCKET_KEY = 'ota.bucket'
const FAILED_KEY = 'ota.failed'
const MAX_FAILED = 20

type Store = Pick<Storage, 'getItem' | 'setItem'>

/** Número 0–99 que se sortea una vez y se conserva: el mismo teléfono cae siempre en el mismo lado del porcentaje. */
export function getBucket(store: Store, random: () => number = Math.random): number {
  const saved = Number(store.getItem(BUCKET_KEY))
  if (store.getItem(BUCKET_KEY) !== null && Number.isInteger(saved) && saved >= 0 && saved < 100) return saved
  const fresh = Math.min(99, Math.floor(random() * 100))
  store.setItem(BUCKET_KEY, String(fresh))
  return fresh
}

export function getFailedVersions(store: Store): string[] {
  try {
    const parsed = JSON.parse(store.getItem(FAILED_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string' && VERSION_RE.test(v)) : []
  } catch {
    return []
  }
}

export function rememberFailedVersion(store: Store, version: string): void {
  if (!VERSION_RE.test(version)) return
  const list = getFailedVersions(store).filter((v) => v !== version)
  list.push(version)
  store.setItem(FAILED_KEY, JSON.stringify(list.slice(-MAX_FAILED)))
}
