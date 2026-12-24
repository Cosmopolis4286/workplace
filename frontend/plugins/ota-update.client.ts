import { Capacitor } from '@capacitor/core'
import {
  decideOta,
  getBucket,
  getFailedVersions,
  parseOtaBundle,
  rememberFailedVersion,
  resolveBundleUrl,
} from '~/utils/otaUpdate'

/**
 * Actualización en vivo del frontend (solo APK de Android). Ver utils/otaUpdate.ts.
 *
 * 1. Al arrancar la app avisa al plugin de que el paquete actual funciona
 *    (`notifyAppReady`): si un paquete nuevo no llega a este punto, el plugin vuelve
 *    solo al anterior.
 * 2. Con la app ya en marcha, consulta el ajuste público `app.ota`; si hay un paquete
 *    nuevo que corresponde a este teléfono, lo descarga (verificando su SHA-256) y lo
 *    deja listo para el siguiente arranque. Nunca recarga la app en medio del uso.
 *
 * Cualquier fallo (sin red, ajuste dañado) equivale a «no actualizar».
 */
export default defineNuxtPlugin((nuxtApp) => {
  if (!import.meta.client) return
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return

  nuxtApp.hook('app:mounted', () => {
    void run().catch(() => { /* la actualización es opcional: la app sigue igual */ })
  })

  async function run() {
    const [{ CapacitorUpdater }, { App }] = await Promise.all([
      import('@capgo/capacitor-updater'),
      import('@capacitor/app'),
    ])

    // Confirma que este paquete arrancó bien (si no, el plugin revierte).
    await CapacitorUpdater.notifyAppReady()

    // Un paquete que el plugin no pudo instalar no se vuelve a intentar en este teléfono.
    await CapacitorUpdater.addListener('updateFailed', (e) => rememberFailedVersion(localStorage, e.bundle.version))

    // No compite con la carga de la pantalla inicial.
    await new Promise((r) => setTimeout(r, 8000))

    const apiBase = useRuntimeConfig().public.apiUrl as string
    const res = await fetch(`${apiBase}/platform-settings/public`, { headers: { Accept: 'application/json' } })
    if (!res.ok) return
    const bundle = parseOtaBundle((await res.json())?.['app.ota'])
    if (!bundle) return

    const [info, current] = await Promise.all([App.getInfo(), CapacitorUpdater.current()])
    const decision = decideOta(bundle, {
      currentVersion: current.bundle.version,
      installedBuild: Number(info.build),
      bucket: getBucket(localStorage),
      failedVersions: getFailedVersions(localStorage),
    })
    if (!decision.install) return

    const url = resolveBundleUrl(bundle.url, apiBase)
    if (!url) return

    // El plugin rechaza el paquete si su SHA-256 no coincide con `checksum`.
    const downloaded = await CapacitorUpdater.download({ url, version: bundle.version, checksum: bundle.checksum })
    await CapacitorUpdater.next({ id: downloaded.id })
  }
})
