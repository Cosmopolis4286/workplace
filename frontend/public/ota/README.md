# Paquetes de actualización en vivo (opcional)

Si no quieres usar un almacenamiento externo, deja aquí el `.zip` que genera el
workflow **Android Release** (`bundle-<versión>-ota.<n>.zip`) y despliega el
frontend: se sirve desde `/ota/…` en tu mismo dominio. Es más lento que un
almacenamiento externo porque requiere desplegar, pero no necesita nada más.

Los `.zip` no se guardan en git (ver `.gitignore`). Más detalles en
`frontend/docs/CAPACITOR_APK_BUILD.md`, sección 17.
