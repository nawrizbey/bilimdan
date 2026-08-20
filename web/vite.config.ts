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
        runtimeCaching: [
          {
            urlPattern: /\/api\/learn\/path$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'learn-path-cache' },
          },
          {
            urlPattern: /\/api\/auth\/me$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'auth-me-cache' },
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
