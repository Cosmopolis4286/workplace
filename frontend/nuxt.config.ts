// https://nuxt.com/docs/api/configuration/nuxt-config
import { defineNuxtConfig } from 'nuxt/config'
import { loadFrontendConfig } from './config/env'

// Configuración: una sola fuente (config/env.ts). En desarrollo manda
// ../.env.dev por encima de Windows, la terminal y frontend/.env.
const publicRuntimeConfig = loadFrontendConfig()

// `nuxt generate` (APK de Capacitor): no hay servidor que devuelva el shell de la
// SPA para rutas como /dashboard; Capacitor responde con index.html. Ahí index.html
// debe ser el shell vacío, no la portada prerenderizada.
const isStaticBuild = process.argv.includes('generate') || process.env.NUXT_STATIC_BUILD === '1'

export default defineNuxtConfig({
  compatibilityDate: '2024-04-03',

  app: {
    head: {
      htmlAttrs: { class: 'scroll-smooth' },
    },
  },

  devServer: {
    host: '0.0.0.0',
    port: 3000,
  },

  devtools: { enabled: true },

  imports: {
    dirs: ['composables/**'],
  },

  components: [
    { path: '~/components', pathPrefix: false },
  ],

  modules: [
    '@nuxtjs/tailwindcss',
    '@vueuse/nuxt',
    '@vite-pwa/nuxt',
    '@pinia/nuxt',
    '@nuxtjs/i18n',
    'vue-sonner/nuxt',
  ],

  i18n: {
    locales: [
      { code: 'es', name: 'Español', file: 'es.json' },
      { code: 'en', name: 'English', file: 'en.json' },
    ],
    defaultLocale: 'es',
    strategy: 'no_prefix',
    bundle: {
      optimizeTranslationDirective: false,
    },
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: 'i18n_redirected',
      redirectOn: 'root',
    },
  },

  tailwindcss: {
    cssPath: '~/assets/css/main.css',
    configPath: 'tailwind.config.js',
    exposeConfig: false,
    viewer: true,
  },

  css: [
    '~/assets/css/main.css',
    '~/assets/css/gradients.css'
  ],

  plugins: [
    '~/plugins/runtime-config-host.client.ts',
    '~/plugins/color-mode.client.ts',
    '~/plugins/chart.client.ts',
    '~/plugins/auth.client.ts',
  ],

  // La app es una SPA (detrás de login, empaquetada en Capacitor). Solo las
  // páginas públicas e invariables se prerenderizan al compilar, para que
  // rastreadores y vistas previas (WhatsApp, Facebook) vean título, metaetiquetas
  // y contenido sin ejecutar JavaScript. Tiendas, productos, perfiles y
  // servicios los resuelve `server/middleware/*-seo.ts` por cada rastreador.
  ssr: !isStaticBuild,
  // El CSS va como archivo (cacheable). Incrustado pesaba ~700 KB en el HTML de cada ruta.
  features: { inlineStyles: false },
  routeRules: isStaticBuild ? {} : {
    '/**': { ssr: false },
    '/': { ssr: true, prerender: true },
    '/privacy': { ssr: true, prerender: true },
    '/terms': { ssr: true, prerender: true },
    '/support': { ssr: true, prerender: true },
    '/download': { ssr: true, prerender: true },
  },
  // Shell de la SPA como archivo: el service worker lo usa como respaldo de
  // navegación (antes era `/`, que ahora es la portada prerenderizada).
  nitro: isStaticBuild ? {} : { prerender: { routes: ['/200.html'] } },
  // Pantalla de carga inicial (antes del JS), mismo diseño que PageLoader.vue.
  spaLoadingTemplate: 'spa-loading-template.html',

  experimental: {
    appManifest: false,
  },

  hooks: {
    // Nuxt añade <link rel="prefetch"> para ~66 fragmentos de JavaScript (1,3 MB) en
    // cada página, también los de pantallas que el usuario quizá nunca abra. En datos
    // móviles compiten con lo que sí se está viendo y gastan plan. Cada pantalla se
    // descarga cuando se visita (y el service worker ya precachea todo para uso sin
    // conexión).
    'build:manifest': (manifest) => {
      for (const key in manifest) manifest[key].prefetch = false
    },
  },

  runtimeConfig: {
    public: publicRuntimeConfig,
  },

  postcss: {
    plugins: {
      tailwindcss: {},
      autoprefixer: {},
    },
  },

  vite: {
    // `qrcode` se importa dinámicamente (compartir tienda): sin esto, el servidor
    // de desarrollo lo descubre al primer clic, re-optimiza y recarga la página
    // o falla la importación, y el QR nunca aparece.
    optimizeDeps: {
      include: ['qrcode'],
    },
    server: {
      fs: {
        allow: ['..']
      }
    }
  },

  pwa: {
    registerType: 'autoUpdate',
    // Avisa (sin abortar el build) si algún archivo supera el límite de
    // precache; antes lo superaba country-state-city (~8,7 MB), ya eliminado.
    showMaximumFileSizeToCacheInBytesWarning: true,
    workbox: {
      navigateFallback: isStaticBuild ? '/' : '/200.html',
      globPatterns: ['**/*.{js,css,html,png,svg,ico,woff2}'],
      maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      // Lecturas públicas del directorio y del catálogo de servicios: se
      // muestra la última copia al instante y se refresca en segundo plano, así
      // un visitante con señal inestable (o sin ella) no ve una pantalla vacía.
      runtimeCaching: [
        {
          urlPattern: ({ url, request }: { url: URL; request: Request }) =>
            request.method === 'GET' &&
            (url.pathname.endsWith('/api/catalog/directory') ||
              url.pathname.includes('/api/services/catalog')),
          handler: 'StaleWhileRevalidate',
          options: {
            cacheName: 'wp-public-catalog',
            expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 3 },
            cacheableResponse: { statuses: [200] },
          },
        },
      ],
    },
    client: {
      installPrompt: true
    },
    manifest: {
      name: 'WorkPlace Manager',
      short_name: 'WorkPlace',
      description: 'Gestor de lugar de trabajo',
      theme_color: '#3b82f6',
      background_color: '#ffffff',
      display: 'standalone',
      orientation: 'portrait',
      scope: '/',
      start_url: '/',
      icons: [
        {
          src: 'icon-192.png',
          sizes: '192x192',
          type: 'image/png'
        },
        {
          src: 'icon-512.png',
          sizes: '512x512',
          type: 'image/png'
        }
      ]
    }
  }
})