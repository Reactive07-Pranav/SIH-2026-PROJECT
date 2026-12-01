import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // On Vercel the API is the Python function in api/index.py on the same domain, so VITE_API_URL stays unset.
  // Set it only to use an API hosted elsewhere, and then it must be https.
  if (env.VERCEL && env.VITE_API_URL && !/^https:\/\//.test(env.VITE_API_URL)) {
    throw new Error('VITE_API_URL must be an https:// URL, or unset to use the API on this Vercel deployment. See DEPLOY.md.')
  }
  const apiUrl = env.VITE_API_URL ?? 'http://localhost:8000'
  let apiOrigin = ''
  try { apiOrigin = new URL(apiUrl).origin } catch { /* relative / empty URL */ }

  return {
    plugins: [
      react(),
      VitePWA({
        // A new version waits until the user taps Reload (UpdatePrompt): never swapped mid-capture, and the old page
        // keeps its own cached chunks until then.
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['favicon.svg', 'icons/icon.svg'],
        manifest: {
          name: 'Field Evidence Logger',
          short_name: 'EvidenceLog',
          description: 'Offline-first evidentiary logging for field drug tests',
          theme_color: '#000000',
          background_color: '#000000',
          display: 'standalone',
          start_url: '/',
          icons: [
            { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }
          ]
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
          // Only Latin + Devanagari font subsets are needed offline; test photos are downloads, not app shell.
          globIgnores: ['**/*{cyrillic,greek,vietnamese}*', '**/noto-sans-devanagari-latin*', 'test-cards/**'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/auth\//],
          runtimeCaching: [
            {
              urlPattern: ({ url }) =>
                url.pathname.startsWith('/api/') ||
                url.pathname.startsWith('/auth/') ||
                (apiOrigin !== '' && url.origin === apiOrigin),
              handler: 'NetworkOnly'
            },
            {
              // Barlow / JetBrains Mono: cached on first load so the PWA keeps its type offline.
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/,
              handler: 'StaleWhileRevalidate',
              options: { cacheName: 'google-fonts-css' }
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts',
                expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] }
              }
            },
            {
              urlPattern: /^https:\/\/tile\.openstreetmap\.org\/.*/,
              handler: 'CacheFirst',
              options: {
                cacheName: 'osm-tiles',
                expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 30 }
              }
            }
          ]
        }
      })
    ],
    server: {
      port: 5173,
      proxy: {
        '/api': { target: env.VITE_PROXY_TARGET || 'http://localhost:8000', changeOrigin: true },
        '/auth': { target: env.VITE_PROXY_TARGET || 'http://localhost:8000', changeOrigin: true }
      }
    }
  }
})
