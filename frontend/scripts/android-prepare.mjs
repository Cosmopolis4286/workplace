#!/usr/bin/env node
/**
 * Prepara `frontend/android/` (generado por `npx cap add android`) para
 * compilar una versión de distribución:
 *   - AndroidManifest.xml de `android-backup/` (permisos y deep links)
 *   - reglas de ProGuard de `android-backup/`
 *   - versionCode/versionName, firma por variables de entorno y minificación
 *   - google-services.json (push) si se entrega
 *
 * Variables: ANDROID_VERSION_CODE (obligatoria), ANDROID_VERSION_NAME
 * (obligatoria), ANDROID_MINIFY=true (opcional), GOOGLE_SERVICES_JSON_FILE
 * (opcional: ruta del archivo). La firma la lee Gradle de ANDROID_KEYSTORE_PATH,
 * ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS y ANDROID_KEY_PASSWORD.
 *
 * Uso (desde frontend/, después de `npx cap add android`):
 *   ANDROID_VERSION_CODE=12 ANDROID_VERSION_NAME=1.0.12 node scripts/android-prepare.mjs
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { patchAppGradle } from './android-prepare-lib.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const androidDir = resolve(root, 'android')
const backupDir = resolve(root, 'android-backup')

if (!existsSync(androidDir)) {
  console.error('No existe frontend/android/. Corre antes `npx cap add android`.')
  process.exit(1)
}

copyFileSync(resolve(backupDir, 'AndroidManifest.xml'), resolve(androidDir, 'app/src/main/AndroidManifest.xml'))
copyFileSync(resolve(backupDir, 'proguard-rules.pro'), resolve(androidDir, 'app/proguard-rules.pro'))

const gradlePath = resolve(androidDir, 'app/build.gradle')
writeFileSync(
  gradlePath,
  patchAppGradle(readFileSync(gradlePath, 'utf8'), {
    versionCode: process.env.ANDROID_VERSION_CODE,
    versionName: process.env.ANDROID_VERSION_NAME,
    minify: process.env.ANDROID_MINIFY === 'true',
  }),
)

const services = process.env.GOOGLE_SERVICES_JSON_FILE
if (services) {
  if (!existsSync(services)) {
    console.error(`GOOGLE_SERVICES_JSON_FILE no existe: ${services}`)
    process.exit(1)
  }
  copyFileSync(services, resolve(androidDir, 'app/google-services.json'))
  console.log('✓ google-services.json copiado (push activado)')
} else {
  console.log('• Sin google-services.json: la APK no recibirá push')
}

console.log(
  `✓ Android listo: versionCode ${process.env.ANDROID_VERSION_CODE}, versionName ${process.env.ANDROID_VERSION_NAME}` +
    (process.env.ANDROID_MINIFY === 'true' ? ', minificada' : ''),
)
