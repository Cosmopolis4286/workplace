import { Capacitor } from '@capacitor/core'
import { App } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import {
  isDismissed,
  parseAppRelease,
  rememberDismissed,
  resolveDownloadUrl,
  updateStatus,
  type AndroidAppRelease,
  type UpdateStatus,
} from '~/utils/appUpdate'

/**
 * Aviso de versión nueva para la APK de Android (se reparte desde el sitio, sin
 * Play Store). Solo actúa dentro de la app Android; en la web no hace nada.
 * Cualquier fallo (sin red, ajuste dañado) equivale a "no avisar": un aviso de
 * actualización nunca debe estorbar el uso de la app.
 */
const release = ref<AndroidAppRelease | null>(null)
const installedBuild = ref(0)
const dismissed = ref(false)
let checked = false

export function useAppUpdate() {
  const config = useRuntimeConfig()
  const apiBase = config.public.apiUrl as string

  const status = computed<UpdateStatus>(() => updateStatus(installedBuild.value, release.value))
  // «Obligatoria» no se puede descartar.
  const visible = computed(() => status.value === 'required' || (status.value === 'available' && !dismissed.value))
  const latestName = computed(() => release.value?.latestVersionName ?? '')

  async function check() {
    if (checked || !import.meta.client) return
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return
    checked = true
    try {
      const info = await App.getInfo()
      installedBuild.value = Number(info.build)
      const res = await fetch(`${apiBase}/platform-settings/public`, { headers: { Accept: 'application/json' } })
      if (!res.ok) return
      const settings = await res.json()
      release.value = parseAppRelease(settings?.['app.android'])
      if (release.value) dismissed.value = isDismissed(localStorage, release.value.latestVersionCode)
    } catch {
      // Sin red o respuesta rara: no avisar.
    }
  }

  function dismiss() {
    if (!release.value || status.value === 'required') return
    rememberDismissed(localStorage, release.value.latestVersionCode)
    dismissed.value = true
  }

  /** Abre la APK en el navegador del sistema: el WebView no descarga archivos. */
  async function openDownload() {
    if (!release.value) return
    const url = resolveDownloadUrl(release.value.downloadUrl, apiBase)
    if (!url) return
    await Browser.open({ url })
  }

  return { status, visible, latestName, check, dismiss, openDownload }
}
