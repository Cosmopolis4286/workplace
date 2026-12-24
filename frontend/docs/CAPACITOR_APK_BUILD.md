# Compilar el APK (Capacitor / Android)

Este documento describe los pasos para generar el APK de WorkPlace Manager a
partir del frontend Nuxt + Capacitor. El proyecto Android nativo vive en
`frontend/android/` (carpeta generada, **no versionada** — ver `.gitignore`).

## 1. Requisitos previos (en la máquina donde se compila)

- **Node.js + pnpm** (igual que para desarrollo web).
- **JDK 17** (Capacitor 8 / Android Gradle Plugin requieren JDK 17).
- **Android SDK** — vía [Android Studio](https://developer.android.com/studio)
  (recomendado, instala SDK + build-tools + platform-tools automáticamente) o
  el SDK command-line tools standalone.
- Variables de entorno: `ANDROID_HOME` (o `ANDROID_SDK_ROOT`) apuntando al SDK,
  y `JAVA_HOME` apuntando al JDK 17.
- Gradle no necesita instalarse manualmente: el wrapper (`gradlew` /
  `gradlew.bat`) descarga Gradle 8.14.3 automáticamente.

## 2. Generar el build web estático

Capacitor empaqueta un build **estático** (no el `node-server` que usa
`pnpm dev`/`nuxt build`). Hay que usar `nuxt generate`, y la URL de la API debe
ser la **URL pública absoluta del backend** (no `localhost`, porque el APK no
corre en la misma máquina que el backend):

```bash
cd frontend
NUXT_PUBLIC_API_URL="https://playrke.com/api" pnpm exec nuxt generate
```

En Windows / PowerShell:
```powershell
$env:NUXT_PUBLIC_API_URL="https://playrke.com/api"
pnpm exec nuxt generate
```

Esto genera `.output/public/` con `index.html` + assets estáticos (47 rutas
prerenderizadas). La URL de la API queda embebida en `index.html` dentro del
`<script>` de runtime config — verificar con:

```bash
grep -o "apiUrl:\"[^\"]*\"" .output/public/index.html
```

> Si cambia el dominio del backend en el futuro, hay que repetir este paso y
> volver a copiar/sincronizar (paso 3) antes de compilar el APK.

## 3. Sincronizar con el proyecto Android

```bash
npx cap copy android   # copia .output/public -> android/app/src/main/assets/public
npx cap sync android   # copy + actualiza plugins nativos (camera, app, etc.)
```

Si `frontend/android/` no existe (primera vez o se borró), antes de sincronizar
hay que crearlo:

```bash
npx cap add android
npx cap sync android
```

> ⚠️ Después de `cap add android` hay que volver a aplicar los permisos manuales
> descritos en la sección 9 (`AndroidManifest.xml`), ya que `cap sync` no los
> agrega automáticamente.

## 3b. Probar en el celular mientras desarrollas (recarga en vivo)

Hay dos formas. Las dos necesitan que el celular y la PC estén en el
**mismo WiFi** y que esté corriendo el entorno híbrido:

```bash
docker compose --env-file .env.dev -f docker-compose.hybrid.yml up -d
cd frontend && pnpm dev
```

Antes de empezar:
- Busca la IP de tu PC en la red: `ipconfig` (Windows) o `ip addr` (Linux),
  p. ej. `192.168.1.50`.
- Abre los puertos **3000** (frontend) y **3001** (backend) en el firewall
  de la PC.
- `.env.dev` debe tener `APP_ENV=development`: solo así el backend acepta
  peticiones desde IPs de la red local (ver CORS en `backend/src/main.ts`).

### Opción A — Navegador del celular (sin instalar nada)

Abre `http://192.168.1.50:3000` en Chrome del celular. Los cambios se
recargan solos. La app reescribe sola la URL del API a la IP de la PC
(`plugins/runtime-config-host.client.ts`).

Limitaciones:
- Chrome bloquea **GPS y cámara** en `http://` que no sea `localhost`. Para
  probarlos, en el celular abre
  `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, agrega
  `http://192.168.1.50:3000` y reinicia Chrome.
- Las notificaciones push (Firebase) son nativas: solo funcionan en la APK.

### Opción B — APK con recarga en vivo (como Expo Go)

La APK de depuración carga la app desde tu `pnpm dev` en vez de los archivos
empaquetados. Se compila una vez; después cada cambio se ve al instante, y
funcionan push, cámara, GPS y deep links.

1. La primera vez, genera el build web (Capacitor exige que exista
   `.output/public`, aunque en este modo no lo use):
   ```bash
   pnpm exec nuxt generate
   ```
2. Sincroniza apuntando a tu PC:
   ```bash
   CAP_SERVER_URL=http://192.168.1.50:3000 npx cap sync android
   ```
   En Windows / PowerShell:
   ```powershell
   $env:CAP_SERVER_URL="http://192.168.1.50:3000"; npx cap sync android
   Remove-Item Env:CAP_SERVER_URL
   ```
   Verás el aviso `⚠️ Modo recarga en vivo…`.
3. Conecta el celular por USB (con *Depuración USB* activada en Opciones de
   desarrollador) y ejecuta:
   ```bash
   npx cap run android
   ```
   O ábrelo en Android Studio (`npx cap open android`) y dale ▶️.
4. Edita código: la app del celular se recarga sola.

Si la app se queda en blanco: revisa que `pnpm dev` esté corriendo, que el
celular abra `http://192.168.1.50:3000` en el navegador (firewall) y que la
IP no haya cambiado (el router puede reasignarla).

> ⚠️ **Antes de compilar una APK para distribuir**, vuelve a sincronizar
> **sin** la variable (`npx cap sync android`, paso 3). Si no, la APK
> seguiría intentando cargar la app desde tu PC.

## 4. Iconos y splash screen

Ya generados a partir de `frontend/capacitor-assets/icon.png` y `splash.png`
(logo de la app, 512x512) usando `@capacitor/assets`. Si el logo cambia,
regenerar con:

```bash
npx --yes @capacitor/assets generate --android --assetPath capacitor-assets
npx cap sync android
```

## 5. Compilar el APK

### Opción A: Android Studio (recomendado para firmar / debug visual)

```bash
npx cap open android
```

Esto abre `frontend/android/` en Android Studio. Desde ahí:
- **Debug APK**: `Build → Build Bundle(s) / APK(s) → Build APK(s)`. El APK
  queda en `android/app/build/outputs/apk/debug/app-debug.apk`.
- **Release APK**: `Build → Generate Signed Bundle / APK`, elegir APK, crear o
  seleccionar un keystore, y completar el wizard.

### Opción B: línea de comandos (gradlew)

Desde `frontend/android/`:

```bash
# Debug (sin firmar con keystore de release, instalable para pruebas)
./gradlew assembleDebug
# APK en: android/app/build/outputs/apk/debug/app-debug.apk

# Release (requiere keystore configurado, ver sección 6)
./gradlew assembleRelease
# APK en: android/app/build/outputs/apk/release/app-release.apk
```

En Windows: `gradlew.bat assembleDebug` / `gradlew.bat assembleRelease`.

## 6. Firma para release (Play Store / distribución)

**Ya configurado** en este proyecto: existe `android/workplace-release.keystore`
(alias `workplace`, RSA 2048, válido hasta 2053) y `android/keystore.properties`
(ambos gitignored — no versionados). `android/app/build.gradle` carga
`keystore.properties` y define `signingConfigs.release`, usado automáticamente
por `buildTypes.release`. Si el archivo no existe, `assembleRelease` produce un
APK sin firmar (`app-release-unsigned.apk`) en vez de fallar.

Las contraseñas del keystore están guardadas fuera del repo (gestor de
contraseñas del usuario) — **sin ellas no se puede actualizar la app ya
publicada con el mismo `appId` (`com.workplace.app`)**.

**Backup**: el archivo binario `workplace-release.keystore` (sin contraseñas,
inútil sin ellas) está respaldado en `frontend/android-backup/` (sí versionado
en git, a diferencia de `frontend/android/`). Ver
[`android-backup/README.md`](../android-backup/README.md) para el flujo de
restauración tras `cap add android`.

Para regenerar desde cero (solo si se pierde el keystore actual y aún no se
publicó ninguna versión con él):

```bash
keytool -genkey -v -keystore workplace-release.keystore -alias workplace \
  -keyalg RSA -keysize 2048 -validity 10000
```

Y crear `android/keystore.properties`:
```properties
storePassword=...
keyPassword=...
keyAlias=workplace
storeFile=workplace-release.keystore
```

Nota: con keystores PKCS12 (formato por defecto en JDKs recientes), `keytool`
ignora `-keypass` si es distinto de `-storepass` — usar la misma contraseña
para `storePassword` y `keyPassword`.

## 7. CORS — backend debe aceptar el origen del WebView

El WebView de Capacitor usa `androidScheme: 'https'` (ver
`capacitor.config.ts`), por lo que las peticiones a la API salen con origen
`https://localhost`, distinto del dominio del frontend web
(`https://playrke.com`). Esto ya está manejado en
`backend/src/main.ts` (`allowedOrigins` incluye `https://localhost` además de
`FRONTEND_URL`) — no requiere configuración adicional en el backend desplegado,
solo asegurarse de desplegar esta versión actualizada.

## 8. Checklist rápido (resumen)

```bash
cd frontend
NUXT_PUBLIC_API_URL="https://playrke.com/api" pnpm exec nuxt generate
npx cap sync android   # SIN CAP_SERVER_URL (ver 3b)
cd android
./gradlew assembleDebug   # o assembleRelease con keystore configurado
```

APK resultante en `android/app/build/outputs/apk/{debug,release}/`.

## 9. Permisos manuales en `AndroidManifest.xml`

`frontend/android/` no está versionado (ver `.gitignore`), así que estos
permisos se pierden si se regenera el proyecto con `cap add android`. Hay que
agregarlos a mano en `android/app/src/main/AndroidManifest.xml`, dentro de
`<manifest>` (fuera de `<application>`):

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
<uses-permission android:name="android.permission.CAMERA" />

<!-- La app funciona sin camara (CameraSource.Prompt permite elegir galeria) -->
<uses-feature android:name="android.hardware.camera" android:required="false" />
<uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />
```

- `INTERNET`: ya lo agrega `cap add android` por defecto.
- `POST_NOTIFICATIONS`: requerido en Android 13+ (API 33+) para que
  `PushNotifications.requestPermissions()` (ver
  `frontend/plugins/push-notifications.client.ts`) pueda solicitar el permiso
  en runtime. Sin esto, las notificaciones push no se mostrarán en dispositivos
  con Android 13 o superior (el `targetSdkVersion` del proyecto es 36).
- `CAMERA` + `<uses-feature>`: declaración explícita recomendada por Capacitor
  para `CameraSource.Prompt` (ver `frontend/composables/useCamera.ts`). Se marca
  `required="false"` para no excluir de la Play Store a dispositivos sin cámara,
  ya que `CameraSource.Prompt` permite elegir galería como alternativa.
- El permiso `USE_BIOMETRIC` que requiere `@aparajita/capacitor-biometric-auth`
  (App Lock) lo agrega automáticamente el manifest del plugin durante el build
  (merge de manifests de Gradle); no requiere edición manual.
- El **intent-filter de deep links** (`autoVerify="true"` para
  `https://playrke.com/reset-password` y `/verify-email`) también se pierde al
  regenerar `android/` — está documentado y copiado en
  `android-backup/AndroidManifest.xml` junto con el resto. Ver sección 12.

## 10. `versionCode` / `versionName`

Definidos en `android/app/build.gradle` (`defaultConfig`), actualmente
`versionCode 1` / `versionName "1.0"`.

- `versionCode` (entero) **debe incrementarse en cada build que se suba a
  Play Store o que se instale sobre una versión anterior en el mismo
  dispositivo** — Android rechaza instalar un APK con `versionCode` igual o
  menor al ya instalado.
- `versionName` (string visible al usuario, ej. `"1.1"`, `"1.0.1"`) se
  actualiza junto con `versionCode` siguiendo semver o el esquema que se
  prefiera.
- Como `android/` se regenera (gitignored), este valor vuelve a `1`/`"1.0"`
  cada vez que se hace `cap add android`. Si ya existe una versión publicada,
  anotar aquí o en `android-backup/` cuál fue el último `versionCode` usado
  para no repetirlo.

## 11. Activar `minifyEnabled` (R8/ProGuard) — opcional

Actualmente `minifyEnabled false` en el build de release (`app-release.apk`
~9.4 MB sin shrinking). Para reducir el tamaño:

1. Copiar `android-backup/proguard-rules.pro` a
   `android/app/proguard-rules.pro` (contiene reglas para Capacitor core,
   plugins, `@aparajita/capacitor-biometric-auth` y
   `@capacitor/push-notifications`/Firebase).
2. Cambiar `minifyEnabled false` → `true` en
   `android/app/build.gradle` (`buildTypes.release`).
3. Compilar `assembleRelease` y **probar exhaustivamente en un dispositivo
   real**: cámara, App Lock (biometría), push notifications y WebView/Bridge.
   R8 puede eliminar clases usadas solo via reflection si las reglas no
   cubren algún plugin nuevo.

No se activó en esta sesión porque no hay forma de probar en dispositivo
real con el backend de producción accesible (`playrke.com`).

## 12. Deep links (Android App Links)

Los enlaces de `https://playrke.com` a `/reset-password`, `/verify-email`,
`/register` (invitaciones `?ref=`), `/loja/*` (tienda y producto), `/p/*`
(perfil), `/pro/*`, `/servicio/*` y `/presupuesto/*` abren la app directamente
en vez del navegador. Así lo que se comparte por WhatsApp (tienda, producto,
invitación) abre la app si está instalada. La lista vive en
`frontend/utils/deepLink.ts` y un test comprueba que coincide con el manifest.
Funciona gracias a:

1. **Intent-filter** en `AndroidManifest.xml` (sección 9, también en
   `android-backup/AndroidManifest.xml`):
   ```xml
   <intent-filter android:autoVerify="true">
       <action android:name="android.intent.action.VIEW" />
       <category android:name="android.intent.category.DEFAULT" />
       <category android:name="android.intent.category.BROWSABLE" />
       <!-- pathPrefix: /reset-password, /verify-email, /register · pathPattern "/x/.*": /loja, /p, /pro, /servicio, /presupuesto (copia completa en android-backup/AndroidManifest.xml) -->
       <data android:scheme="https" android:host="playrke.com" android:pathPrefix="/register" />
       <data android:scheme="https" android:host="playrke.com" android:pathPattern="/loja/.*" />
   </intent-filter>
   ```
2. **`frontend/public/.well-known/assetlinks.json`** — verificación del
   dominio. Incluido en `.output/public/` por `nuxt generate` (Nuxt copia
   `public/` a la raíz del output), por lo que queda servido en
   `https://playrke.com/.well-known/assetlinks.json` tras el próximo deploy
   del frontend. Contiene los fingerprints SHA-256 de:
   - `workplace-release.keystore` (release): `5B:37:91:BD:A2:70:5B:91:EA:69:7E:B4:BD:B9:B6:A3:5C:57:6A:97:B0:A3:73:0C:87:31:1B:AF:72:8C:B7:14`
   - `debug.keystore` (debug, `~/.android/debug.keystore`, password `android`):
     `98:3B:F8:44:A9:A1:7D:83:1B:B0:22:5C:56:53:37:F2:43:63:7D:62:B1:0B:3B:64:2F:CD:7F:EB:26:85:0B:C1`

   **Play App Signing:** si la app se publica en Play Store, Google re-firma
   el APK con SU clave: hay que agregar a `assetlinks.json` el SHA-256 de
   «Firma de la app» (Play Console → Integridad de la app), o los enlaces
   dejarán de abrir la app en los teléfonos que la instalen desde Play.

   Si se regenera el keystore release o se firma con uno nuevo, hay que
   recalcular el fingerprint (`keytool -list -v -keystore ... | grep SHA256`)
   y actualizar `assetlinks.json`.
3. **Listener `appUrlOpen`** (valida host `https` y prefijo con `deepLinkTarget`) en `frontend/plugins/capacitor-init.client.ts` —
   cuando Android abre la app vía App Link, Capacitor emite la URL completa
   (`https://playrke.com/reset-password?token=...`); el listener extrae
   `pathname + search` y navega el SPA con `navigateTo()`.

**Verificación**: Android revalida `assetlinks.json` al instalar la app (o
puede forzarse con `adb shell pm verify-app-links --re-verify
com.workplace.app`). Si el archivo no es accesible (404, redirect, etc.), el
sistema cae de vuelta al navegador — el flujo sigue funcionando, solo sin la
apertura directa en la app.

## 13. Crash/error tracking (Sentry) — opcional

`@sentry/capacitor` + `@sentry/vue` están instalados pero **desactivados por
defecto**: `frontend/plugins/sentry.client.ts` solo inicializa Sentry si
`NUXT_PUBLIC_SENTRY_DSN` no está vacío (import dinámico, no afecta el tamaño
del chunk de entrada si no se usa).

Para activarlo:

1. Crear un proyecto en [sentry.io](https://sentry.io) (plataforma "Vue" o
   "Capacitor").
2. Copiar el DSN del proyecto (`Settings → Client Keys (DSN)`).
3. Configurar `NUXT_PUBLIC_SENTRY_DSN=https://...@....ingest.sentry.io/...`
   al compilar (mismo mecanismo que `NUXT_PUBLIC_API_URL`, ver sección 2):
   ```bash
   NUXT_PUBLIC_API_URL="https://playrke.com/api" \
   NUXT_PUBLIC_SENTRY_DSN="https://...@....ingest.sentry.io/..." \
   pnpm exec nuxt generate
   ```
4. `npx cap sync android` + rebuild — el plugin nativo `sentry-capacitor` ya
   queda registrado (9 plugins) y agrega ~3-4 MB al APK (SDK nativo de
   crash-handling para Android).

Sin DSN, el código de Sentry permanece sin cargarse y el tamaño del APK no
incluye el SDK nativo no inicializado (pero las dependencias del proyecto
Gradle sí quedan instaladas tras `cap sync`, ya que Capacitor registra todos
los plugins instalados independientemente de si se usan en runtime).


## 13. Compartir y guardar archivos en la app

El WebView de Android **no** soporta `navigator.share` ni las descargas con
`<a download>`. Por eso todo lo que comparte o descarga pasa por
`frontend/utils/nativeFile.ts`:

- `shareLink({ title, url })` — hoja de compartir del sistema (app y navegadores
  que la tienen); si no, copia el enlace.
- `saveBlob(blob, nombre)` / `saveDataUrl(dataUrl, nombre)` — en la app escribe el
  archivo en la caché (`@capacitor/filesystem`) y abre la hoja de compartir
  (`@capacitor/share`) para guardarlo en Archivos/Drive o mandarlo por WhatsApp;
  en la web descarga como siempre.
- En la app el cartel QR no se imprime desde un iframe (el WebView no imprime):
  se entrega la imagen.

Después de `pnpm install` hay que correr `npx cap sync android` para que Android
incluya los plugins `share` y `filesystem`. **No probado en dispositivo.**


## 14. Build automático en GitHub Actions (APK + AAB firmados)

El workflow `.github/workflows/android-release.yml` hace lo mismo que las
secciones 3–9 sin tocar tu PC: `nuxt generate` → `cap add android` → íconos →
`scripts/android-prepare.mjs` → `cap sync` → `gradlew assembleRelease
bundleRelease` → verifica la firma → sube la **APK** y el **AAB** (Play Store)
como artefactos del run (30 días).

**Cómo correrlo:** Actions → *Android Release* → *Run workflow* (URL de la API,
versionName opcional, minificar opcional), o `git tag android-v1.0.12 && git push
origin android-v1.0.12`. No corre en pull requests: así los secretos de firma
nunca se exponen a código de una rama ajena.

**Una sola vez — secretos** (Settings → Secrets and variables → Actions):

| Secreto | Valor |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | `base64 -w0 workplace-release.keystore` |
| `ANDROID_KEYSTORE_PASSWORD` | contraseña del keystore |
| `ANDROID_KEY_PASSWORD` | contraseña de la clave |
| `ANDROID_KEY_ALIAS` | opcional; por defecto `workplace` |
| `GOOGLE_SERVICES_JSON_BASE64` | opcional: `base64 -w0 google-services.json` de Firebase (activa el push) |

Sin keystore el run compila una APK de **depuración** y lo avisa (sirve para
probar el flujo, no para repartir).

**Versión:** `versionCode = número de run + 100` (siempre sube, requisito de
Play); `versionName` = el input, o la etiqueta `android-vX`, o `1.0.<run>`.

**`scripts/android-prepare.mjs`** aplica sobre el proyecto generado: el
`AndroidManifest.xml` y las reglas ProGuard de `android-backup/`, la versión, el
bloque de firma por variables de entorno y `google-services.json`. Falla con un
mensaje claro si una actualización de Capacitor cambia la plantilla de
`build.gradle` (tests en `test/unit/androidPrepare.test.ts`). También sirve en
local: tras `npx cap add android`, `ANDROID_VERSION_CODE=… ANDROID_VERSION_NAME=…
node scripts/android-prepare.mjs`.

### Sacar el keystore del repositorio (pendiente de ti)
`android-backup/workplace-release.keystore` está versionado. Las contraseñas no,
pero un keystore no debe vivir en git. **No lo borres antes de guardarlo en dos
sitios** (gestor de contraseñas + el secreto `ANDROID_KEYSTORE_BASE64`): si se
pierde, no se puede actualizar la app ya publicada. Cuando esté a salvo:
`git rm frontend/android-backup/workplace-release.keystore`. El archivo seguirá en
el historial; si hubo contraseñas débiles, lo más seguro es publicar en Play con
*Play App Signing* y una clave de subida nueva.

### Pendiente de verificar
El flujo se validó con `actionlint` y probando el parche contra la plantilla real
de Capacitor 8, pero **no se ha ejecutado de punta a punta** (el entorno donde se
escribió no tiene Android SDK). El primer run puede necesitar un ajuste.


## 15. Aviso de «versión nueva» en la app

La APK se reparte desde el sitio (no pasa por Play Store), así que la app no se
entera sola de que hay otra. Flujo:

1. Corres el workflow **Android Release** (sección 14). En el resumen del run
   aparece el `versionCode` y el nombre de la versión.
2. Subes la APK a `/downloads/workplace-manager.apk` (o a otro https).
3. Entras como SUPERADMIN a **Ajustes de la plataforma → App Android** y escribes
   el *último código de versión* y el nombre. Eso es todo: sin desplegar.
4. Las apps instaladas con un código menor muestran un aviso con el botón
   «Actualizar», que abre la APK en el navegador (el WebView no descarga). El
   usuario puede descartarlo; vuelve a salir cuando haya otra versión.
   Si pones un *mínimo compatible*, las apps por debajo de él ven el aviso sin
   poder descartarlo (no se bloquea el uso de la app).

El ajuste es `app.android` (público, auditado). Con código 0 —el valor por
defecto— no se avisa a nadie. El enlace solo puede ser https o una ruta del propio
sitio. Código: `utils/appUpdate.ts`, `composables/core/useAppUpdate.ts`,
`components/layout/AppUpdateBanner.vue`.

Usa `@capacitor/browser`: tras `pnpm install` corre `npx cap sync android`. En el
teléfono, Android pedirá permitir «instalar apps desconocidas» al navegador la
primera vez. **No probado en dispositivo.**


## 17. Actualización en vivo del frontend (sin reinstalar la APK)

Sirve para corregir la **web** de la app ya instalada (HTML/CSS/JS) sin esperar a
que cada usuario instale una APK nueva. **No** cambia código nativo: si el cambio
toca plugins de Capacitor, manifest o permisos, sigue haciendo falta una APK nueva
(sección 15). Usa el plugin `@capgo/capacitor-updater` en **modo manual y
autoalojado**: no hay servicio de terceros, y las estadísticas del plugin están
desactivadas (`statsUrl: ''` en `capacitor.config.ts`).

**Google Play:** la política de Dispositivos y Red permite actualizar JavaScript que
corre en un WebView, pero prohíbe descargar código nativo (`.dex`, `.jar`, `.so`) y
pide que sean cambios menores que no alteren la función principal de la app.
Revisa la política vigente en Play Console antes de depender de esto para algo grande.

Flujo:

1. Corres **Android Release** (sección 14). Además de la APK, el run sube un
   artefacto `ota-<versión>-ota.<n>` con `bundle-….zip` (la web ya compilada) y su
   suma SHA-256; el resumen del run las lista.
2. Subes el `.zip` a un https (o lo dejas en `frontend/public/ota/` y despliegas).
3. SUPERADMIN → **Ajustes de la plataforma → App Android (actualización en vivo)**:
   versión, enlace, SHA-256, APK mínima y porcentaje. Se guarda en `app.ota`
   (público, auditado). Empieza con **10 %**, mira Sentry y sube a 100 %.
4. Cada teléfono, ~8 s después de abrir la app, consulta `app.ota`; si le toca
   (APK ≥ mínima, dentro del porcentaje, versión distinta y no fallida antes),
   descarga el `.zip`, el plugin verifica la suma y queda **listo para el siguiente
   arranque**. Nunca recarga la app en medio del uso.
5. **Reversión automática:** si el paquete nuevo no llega a llamar a
   `notifyAppReady()` en 10 s (`appReadyTimeout`), el plugin vuelve solo al
   anterior y esa versión no se reintenta en ese teléfono.

Frenar una publicación mala: desactiva el interruptor o baja el porcentaje a 0
(solo frena a quien aún no la recibió); para los que ya la instalaron, publica de
nuevo el paquete anterior con un nombre de versión nuevo.

El despliegue gradual es por teléfono (un número 0–99 sorteado una vez y guardado),
no por usuario. Un paquete solo cambia la web: el `versionCode` mínimo existe para no
mandar JavaScript que use plugins nativos que una APK antigua no tiene. Al instalar
una APK nueva se descartan los paquetes descargados (`resetWhenUpdate`).

Código: `utils/otaUpdate.ts`, `plugins/ota-update.client.ts`, ajuste `app.ota` en el
backend (`platform-settings.service.ts`). Tras `pnpm install`, `npx cap sync android`.
**No probado en un teléfono real**: antes de usarlo en producción, instala una APK
con el plugin, publica un paquete al 100 % y confirma que se activa y que uno roto
revierte.

## 16. Tokens de sesión en almacenamiento seguro

En la web los tokens viven en cookies httpOnly. En la app no hay cookies de
sesión, así que estaban en `localStorage` (texto plano en el WebView). Ahora van
en el almacén seguro del sistema con `@aparajita/capacitor-secure-storage`
(Android: AES-GCM con una clave del Keystore; iOS: Keychain).

- `utils/tokenVault.ts` (lógica, con tests) y `utils/secureTokens.ts` (plugin).
- `plugins/auth.client.ts` espera `hydrateNativeSession()` antes de verificar la
  sesión: el almacén es asíncrono y la primera petición debe salir con token.
- **Migración sin cerrar sesiones:** si el teléfono tiene los tokens en
  `localStorage` (versión anterior), se pasan al almacén seguro y se borra la
  copia en claro. Si el almacén falla, se conservan en `localStorage` (la sesión
  sigue) y se avisa en consola.
- Cierre de sesión borra los dos sitios. Las operaciones van en cola para que un
  cierre lento no borre el inicio de sesión siguiente.
- Si Android restaura una copia de respaldo en otro teléfono, la clave del
  Keystore no viaja: el almacén no se puede leer y el usuario simplemente vuelve
  a iniciar sesión.

**Límite:** protege el dato en reposo (copias de respaldo, lectura del
almacenamiento, root). **No** protege contra un XSS: el JavaScript de la propia
app sí puede pedirle el token al almacén. Tras `pnpm install` hay que correr
`npx cap sync android` y recompilar. **No probado en dispositivo.**
