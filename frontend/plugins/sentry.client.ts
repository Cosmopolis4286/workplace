// Sentry se carga en segundo plano: antes el plugin esperaba (`await`) a descargar
// ~450 KB de JavaScript antes de montar la app, retrasando la primera pantalla.
// Mientras llega, los errores se guardan en memoria y se envían al iniciar.
export default defineNuxtPlugin((nuxtApp) => {
  const { sentryDsn, environment } = useRuntimeConfig().public

  // Sin DSN configurado, Sentry permanece desactivado (no-op) y no se
  // incluye en el chunk de entrada (import dinámico)
  if (!sentryDsn) {
    return
  }

  const pending: unknown[] = []
  const buffer = (e: unknown) => { if (pending.length < 20) pending.push(e) }
  const onError = (ev: ErrorEvent) => buffer(ev.error ?? ev.message)
  const onRejection = (ev: PromiseRejectionEvent) => buffer(ev.reason)
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  nuxtApp.hook('vue:error', buffer)

  const start = async () => {
    const [Sentry, SentryVue] = await Promise.all([
      import('@sentry/capacitor'),
      import('@sentry/vue'),
    ])

    Sentry.init(
      {
        dsn: sentryDsn,
        environment,
        tracesSampleRate: 0.1,
        siblingOptions: {
          vueOptions: {
            app: nuxtApp.vueApp,
            attachProps: true,
            attachErrorHandler: true,
          },
        },
      },
      SentryVue.init,
    )

    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
    // Los errores ocurridos mientras cargaba Sentry (ya dejaron de capturarse arriba).
    for (const e of pending.splice(0)) Sentry.captureException(e)
  }

  // Tras el primer dibujado: no compite con la carga de la pantalla inicial.
  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback
  const run = () => { start().catch(() => { /* Sentry es opcional: si no carga, la app sigue */ }) }
  if (idle) idle(run, { timeout: 4000 })
  else setTimeout(run, 1500)
})
