import { describe, expect, it } from 'vitest'
import { decideOta, getBucket, getFailedVersions, parseOtaBundle, rememberFailedVersion, type OtaBundle } from '~/utils/otaUpdate'

const raw = { enabled: true, version: '1.0.20-ota.7', url: 'https://playrke.com/ota/b.zip', checksum: 'a'.repeat(64), minVersionCode: 100, rolloutPercent: 50 }
const bundle = parseOtaBundle(raw) as OtaBundle
const ctx = { currentVersion: 'builtin', installedBuild: 120, bucket: 10, failedVersions: [] as string[] }

function memory() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

describe('parseOtaBundle', () => {
  it('lee un paquete válido', () => expect(bundle).toMatchObject({ version: '1.0.20-ota.7', minVersionCode: 100, rolloutPercent: 50 }))

  it('apagado o dañado equivale a no actualizar', () => {
    expect(parseOtaBundle({ ...raw, enabled: false })).toBeNull()
    for (const bad of [null, undefined, 'x', 5, [], { ...raw, checksum: 'ZZ' }, { ...raw, checksum: 'A'.repeat(64) }, { ...raw, version: '' },
      { ...raw, version: 'a b' }, { ...raw, url: '' }, { ...raw, rolloutPercent: 101 }, { ...raw, rolloutPercent: -1 }, { ...raw, minVersionCode: 1.5 }]) {
      expect(parseOtaBundle(bad)).toBeNull()
    }
  })
})

describe('decideOta', () => {
  it('instala un paquete nuevo en un teléfono dentro del despliegue', () => expect(decideOta(bundle, ctx)).toEqual({ install: true }))

  it('no reinstala la versión que ya corre', () => {
    expect(decideOta(bundle, { ...ctx, currentVersion: bundle.version })).toEqual({ install: false, reason: 'ya-instalada' })
  })

  it('respeta la APK mínima (falta código nativo en APK antiguas)', () => {
    expect(decideOta(bundle, { ...ctx, installedBuild: 99 })).toEqual({ install: false, reason: 'apk-antigua' })
    expect(decideOta(bundle, { ...ctx, installedBuild: 100 })).toEqual({ install: true })
  })

  it('despliegue gradual: el límite es exclusivo (50 % = buckets 0–49)', () => {
    expect(decideOta(bundle, { ...ctx, bucket: 49 })).toEqual({ install: true })
    expect(decideOta(bundle, { ...ctx, bucket: 50 })).toEqual({ install: false, reason: 'fuera-del-despliegue' })
    expect(decideOta({ ...bundle, rolloutPercent: 0 }, { ...ctx, bucket: 0 })).toMatchObject({ install: false })
    expect(decideOta({ ...bundle, rolloutPercent: 100 }, { ...ctx, bucket: 99 })).toEqual({ install: true })
  })

  it('no reintenta una versión que ya falló en este teléfono', () => {
    expect(decideOta(bundle, { ...ctx, failedVersions: [bundle.version] })).toEqual({ install: false, reason: 'fallo-previo' })
  })

  it('sin versionCode conocido no instala', () => {
    expect(decideOta(bundle, { ...ctx, installedBuild: NaN })).toEqual({ install: false, reason: 'build-desconocido' })
    expect(decideOta(bundle, { ...ctx, installedBuild: 0 })).toEqual({ install: false, reason: 'build-desconocido' })
  })
})

describe('memoria local', () => {
  it('el número del despliegue se sortea una vez y se conserva', () => {
    const store = memory()
    const first = getBucket(store, () => 0.37)
    expect(first).toBe(37)
    expect(getBucket(store, () => 0.9)).toBe(37)
  })

  it('un valor guardado dañado se vuelve a sortear dentro de 0–99', () => {
    const store = memory(); store.setItem('ota.bucket', 'abc')
    expect(getBucket(store, () => 0.999999)).toBe(99)
  })

  it('recuerda las versiones fallidas sin repetirlas y tolera datos dañados', () => {
    const store = memory()
    rememberFailedVersion(store, '1.0.1'); rememberFailedVersion(store, '1.0.2'); rememberFailedVersion(store, '1.0.1')
    expect(getFailedVersions(store)).toEqual(['1.0.2', '1.0.1'])
    rememberFailedVersion(store, 'con espacio <b>')
    expect(getFailedVersions(store)).toEqual(['1.0.2', '1.0.1'])
    store.setItem('ota.failed', '{no es json')
    expect(getFailedVersions(store)).toEqual([])
  })
})
