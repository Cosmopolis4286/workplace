import { describe, expect, it } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { SIGNING_MARKER, parseVersionCode, parseVersionName, patchAppGradle } from '../../scripts/android-prepare-lib.mjs'

// Plantilla real de Capacitor 8 (recortada a lo que el script toca).
const TEMPLATE = `apply plugin: 'com.android.application'

android {
    namespace = "com.workplace.app"
    compileSdk = rootProject.ext.compileSdkVersion
    defaultConfig {
        applicationId "com.workplace.app"
        versionCode 1
        versionName "1.0"
    }
    buildTypes {
        release {
            minifyEnabled false
            proguardFiles getDefaultProguardFile('proguard-android.txt'), 'proguard-rules.pro'
        }
    }
}
`

describe('patchAppGradle', () => {
  const patched = patchAppGradle(TEMPLATE, { versionCode: 42, versionName: '1.0.42' })

  it('fija versionCode y versionName', () => {
    expect(patched).toContain('versionCode 42')
    expect(patched).toContain('versionName "1.0.42"')
    expect(patched).not.toContain('versionCode 1\n')
  })

  it('agrega la firma por variables de entorno una sola vez y solo si hay keystore', () => {
    expect(patched).toContain(SIGNING_MARKER)
    expect(patched).toContain('System.getenv("ANDROID_KEYSTORE_PATH")')
    expect(patched).toContain('signingConfig signingConfigs.release')
    // El bloque de firma va dentro de android { }, antes de defaultConfig.
    expect(patched.indexOf('signingConfigs {')).toBeLessThan(patched.indexOf('defaultConfig'))
  })

  it('es idempotente', () => {
    const again = patchAppGradle(patched, { versionCode: 43, versionName: '1.0.43' })
    expect(again.split(SIGNING_MARKER).length).toBe(2)
    expect(again).toContain('versionCode 43')
    expect(again.match(/signingConfig signingConfigs\.release/g)).toHaveLength(1)
  })

  it('minifica solo si se pide', () => {
    expect(patched).toContain('minifyEnabled false')
    expect(patchAppGradle(TEMPLATE, { versionCode: 1, versionName: '1.0', minify: true })).toContain('minifyEnabled true')
  })

  it('falla en voz alta si la plantilla cambia', () => {
    expect(() => patchAppGradle('android { }', { versionCode: 1, versionName: '1.0' })).toThrow(/versionCode/)
    expect(() =>
      patchAppGradle(TEMPLATE.replace('defaultConfig', 'otraCosa'), { versionCode: 1, versionName: '1.0' }),
    ).toThrow(/defaultConfig/)
  })
})

describe('versiones', () => {
  it('valida el versionCode', () => {
    expect(parseVersionCode('123')).toBe(123)
    for (const bad of [undefined, '', '0', '-1', '1.5', 'abc', '3000000000']) {
      expect(() => parseVersionCode(bad)).toThrow(/ANDROID_VERSION_CODE/)
    }
  })
  it('valida el versionName (sin comillas ni espacios que rompan el gradle)', () => {
    expect(parseVersionName('1.0.12')).toBe('1.0.12')
    expect(parseVersionName('2.1.0-beta+3')).toBe('2.1.0-beta+3')
    for (const bad of [undefined, '', '1.0"; rm -rf', '1 0']) {
      expect(() => parseVersionName(bad)).toThrow(/ANDROID_VERSION_NAME/)
    }
  })
})

describe('archivos de respaldo que usa el script', () => {
  it('existen el manifest y las reglas de ProGuard', () => {
    for (const f of ['AndroidManifest.xml', 'proguard-rules.pro']) {
      expect(existsSync(resolve(__dirname, '../../android-backup', f))).toBe(true)
    }
    expect(readFileSync(resolve(__dirname, '../../android-backup/AndroidManifest.xml'), 'utf8')).toContain('autoVerify')
  })
})
