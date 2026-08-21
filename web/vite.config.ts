import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// Product name lives in one place. Keep this in sync with the default in
// web/src/lib/brand.ts — the app bundle reads it from there, while the manifest
// and index.html <title> are patched here (this file runs before the bundle
// exists, so it cannot import brand.ts).
const DEFAULT_APP_NAME = 'Bilimdan'
const APP_NAME = process.env.VITE_APP_NAME || DEFAULT_APP_NAME

/**
 * Fills %VITE_APP_NAME% in index.html. Vite's own env substitution only fires
 * for vars it has loaded from a .env file; this makes the default work with no
 * .env present, so a plain `npm run build` never ships a raw placeholder.
 */
function appNameHtml() {
  return {
    name: 'app-name-html',
    transformIndexHtml(html: string) {
      return html.replaceAll('%VITE_APP_NAME%', APP_NAME)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    appNameHtml(),
    VitePWA({
      registerType: 'autoUpdate',
      // Registration is done by hand via `virtual:pwa-register/react`
      // (UpdateToast.tsx) instead of the plugin's auto-injected script, so
      // the app can show a "jańalanıw bar" toast instead of a silent reload.
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icons.svg'],
      manifest: {
        name: APP_NAME,
        short_name: APP_NAME,
        description: `${APP_NAME} — inglizshha sózlerdi úyreniw platforması`,
        theme_color: '#22C55E',
        background_color: '#22C55E',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        // A stale cached deploy must never keep serving stale JS against a
        // newer API — force Workbox to check for a new service worker (and
        // therefore a new precache manifest) on every page load rather than
        // only every 24h, so `UpdateToast` can surface an update promptly.
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [
          {
            urlPattern: /\/api\/learn\/path$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'learn-path-cache', expiration: { maxEntries: 5 } },
          },
          {
            urlPattern: /\/api\/auth\/me$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'auth-me-cache', expiration: { maxEntries: 5 } },
          },
          // Quiz/listen question banks and a unit's game words are small,
          // near-static content (D3) — caching the last-seen response lets
          // the games hub, quiz and listen screens still open offline once
          // visited online at least once, same as the learn path above.
          {
            urlPattern: /\/api\/quiz(\?.*)?$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'quiz-cache', expiration: { maxEntries: 10 } },
          },
          {
            urlPattern: /\/api\/listen$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'listen-cache', expiration: { maxEntries: 5 } },
          },
          {
            // 18 units × up to 3 UI languages (TASK.md B1/B2) is a small,
            // known ceiling — sized with headroom rather than tuned tight.
            urlPattern: /\/api\/units\/\d+\/words(\?.*)?$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'unit-words-cache', expiration: { maxEntries: 60 } },
          },
        ],
      },
    }),
  ],
  server: {
    proxy: {
      '/api': { target: 'http://localhost:4000', changeOrigin: true },
      '/ws': { target: 'ws://localhost:4000', ws: true },
    },
  },
  preview: {
    proxy: {
      '/api': { target: 'http://localhost:4000', changeOrigin: true },
      '/ws': { target: 'ws://localhost:4000', ws: true },
    },
  },
})
