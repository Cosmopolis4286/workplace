/**
 * Transformaciones puras para preparar el proyecto Android que genera
 * `npx cap add android` (la carpeta `android/` no se versiona). Van aparte del
 * script que toca el disco para poder probarlas.
 *
 * Fallan en voz alta si la plantilla de Capacitor cambia (tras una
 * actualización): mejor un build roto con un mensaje claro que una APK sin firma
 * o con versión equivocada.
 */

export const SIGNING_MARKER = '// workplace:signing'

const SIGNING_BLOCK = `    ${SIGNING_MARKER}
    signingConfigs {
        release {
            // Solo si el CI/el equipo entrega el keystore por variables de
            // entorno; sin ellas el build de release queda sin firmar.
            def ksPath = System.getenv("ANDROID_KEYSTORE_PATH")
            if (ksPath) {
                storeFile file(ksPath)
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS") ?: "workplace"
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }
`

export function parseVersionCode(raw) {
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1 || value > 2_100_000_000) {
    throw new Error(`ANDROID_VERSION_CODE inválido: "${raw}" (entero entre 1 y 2100000000)`)
  }
  return value
}

export function parseVersionName(raw) {
  const value = String(raw ?? '').trim()
  if (!/^[0-9A-Za-z][0-9A-Za-z.+_-]{0,39}$/.test(value)) {
    throw new Error(`ANDROID_VERSION_NAME inválido: "${raw}"`)
  }
  return value
}

function replaceOnce(source, pattern, replacement, what) {
  if (!pattern.test(source)) {
    throw new Error(`No se encontró ${what} en android/app/build.gradle: ¿cambió la plantilla de Capacitor?`)
  }
  return source.replace(pattern, replacement)
}

/** versionCode/versionName, bloque de firma y (opcional) minificación. Idempotente. */
export function patchAppGradle(source, { versionCode, versionName, minify = false }) {
  let out = source
  out = replaceOnce(out, /versionCode\s+\d+/, `versionCode ${parseVersionCode(versionCode)}`, 'versionCode')
  out = replaceOnce(out, /versionName\s+"[^"]*"/, `versionName "${parseVersionName(versionName)}"`, 'versionName')

  if (!out.includes(SIGNING_MARKER)) {
    out = replaceOnce(out, /(\n {4}defaultConfig \{)/, `\n${SIGNING_BLOCK}$1`, 'defaultConfig')
    out = replaceOnce(
      out,
      /(buildTypes \{\n\s+release \{\n)/,
      `$1            if (System.getenv("ANDROID_KEYSTORE_PATH")) {\n                signingConfig signingConfigs.release\n            }\n`,
      'buildTypes.release',
    )
  }

  out = replaceOnce(out, /minifyEnabled (true|false)/, `minifyEnabled ${minify ? 'true' : 'false'}`, 'minifyEnabled')
  return out
}
