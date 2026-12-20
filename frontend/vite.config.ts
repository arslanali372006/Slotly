import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'
import { APP_NAME, TAGLINE } from './src/config/brand.ts'

const tokens = readFileSync(new URL('./src/styles/tokens.css', import.meta.url), 'utf8')
const accent = tokens.match(/--accent:\s*(#[\da-fA-F]{6})/)?.[1]

if (!accent) {
  throw new Error('The accent token must be a six-digit CSS color.')
}

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: APP_NAME,
        short_name: APP_NAME,
        description: TAGLINE,
        theme_color: accent,
        background_color: '#faf7f5',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // config.js is rewritten at deploy time and must never be served from the cache.
        globIgnores: [
          'config.js',
          // Only the Latin and Arabic font subsets are ever needed (English and Urdu); skip the rest.
          '**/*cyrillic*', '**/*greek*', '**/*vietnamese*', '**/*latin-ext*',
        ],
        navigateFallbackDenylist: [/^\/config\.js$/],
      },
    }),
  ],
  server: {
    host: 'localhost',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: 'localhost',
    port: 3000,
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    clearMocks: true,
    restoreMocks: true,
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
