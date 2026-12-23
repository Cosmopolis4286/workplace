import { describe, expect, it } from 'vitest'
import { isDismissed, parseAppRelease, rememberDismissed, resolveDownloadUrl, updateStatus } from '../../utils/appUpdate'

const release = (over: Record<string, unknown> = {}) =>
  parseAppRelease({
    latestVersionCode: 120,
    latestVersionName: '1.0.20',
    minVersionCode: 0,
    downloadUrl: '/downloads/workplace-manager.apk',
    ...over,
  })

describe('parseAppRelease', () => {
  it('lee un ajuste válido', () => {
    expect(release()).toEqual({
      latestVersionCode: 120,
      latestVersionName: '1.0.20',
      minVersionCode: 0,
      downloadUrl: '/downloads/workplace-manager.apk',
    })
  })
  it('descarta lo que no es válido', () => {
    for (const bad of [null, undefined, 'x', 3, [], {}]) expect(parseAppRelease(bad)).toBeNull()
    expect(release({ latestVersionCode: '120' })).toBeNull()
    expect(release({ latestVersionCode: 1.5 })).toBeNull()
    expect(release({ downloadUrl: '' })).toBeNull()
  })
})

describe('updateStatus', () => {
  it('avisa solo si la instalada es más vieja', () => {
    expect(updateStatus(101, release())).toBe('available')
    expect(updateStatus(120, release())).toBe('none')
    expect(updateStatus(130, release())).toBe('none')
  })
  it('es obligatoria bajo el mínimo', () => {
    expect(updateStatus(99, release({ minVersionCode: 100 }))).toBe('required')
    expect(updateStatus(100, release({ minVersionCode: 100 }))).toBe('available')
  })
  it('no avisa si no hay versión publicada o no se conoce la instalada', () => {
    expect(updateStatus(5, release({ latestVersionCode: 0 }))).toBe('none')
    expect(updateStatus(5, null)).toBe('none')
    expect(updateStatus(NaN, release())).toBe('none')
    expect(updateStatus(0, release())).toBe('none')
  })
})

describe('resolveDownloadUrl', () => {
  it('resuelve una ruta del sitio contra el origen de la API', () => {
    expect(resolveDownloadUrl('/downloads/a.apk', 'https://playrke.com/api')).toBe('https://playrke.com/downloads/a.apk')
  })
  it('deja pasar https absoluto y rechaza lo demás', () => {
    expect(resolveDownloadUrl('https://cdn.x.com/a.apk', 'https://playrke.com/api')).toBe('https://cdn.x.com/a.apk')
    for (const bad of ['http://x.com/a.apk', 'javascript:alert(1)', '//evil.com/a.apk', 'data:text/html,x', 'a.apk']) {
      expect(resolveDownloadUrl(bad, 'https://playrke.com/api')).toBeNull()
    }
    expect(resolveDownloadUrl('/a.apk', 'no es url')).toBeNull()
  })
})

describe('descartar el aviso', () => {
  it('vale para esa versión y vuelve a avisar con otra', () => {
    const store: Record<string, string> = {}
    const storage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v) }
    expect(isDismissed(storage, 120)).toBe(false)
    rememberDismissed(storage, 120)
    expect(isDismissed(storage, 120)).toBe(true)
    expect(isDismissed(storage, 121)).toBe(false)
  })
})
